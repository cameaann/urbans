import { afterAll, describe, expect, it } from 'vitest';
import {
  addPlace,
  approveSubmission,
  DuplicatePlace,
  getPlace,
  listPlacesForMap,
  listSubmissions,
  rejectSubmission,
  SubmissionGone,
  updatePlace,
  WriteRefused,
} from '@/lib/place-library';
import { anonymousClient, deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

const created: string[] = [];

afterAll(async () => {
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
  await deleteTestUsers();
});

const TEST_ADDRESS = 'Testikatu 1, 00100 Helsinki';

/** A Participant's new Place, made through the library as the Participant makes it. */
async function submitPlace(name = `Test: submitted ${crypto.randomUUID()}`) {
  const author = await participantClient();
  const result = await addPlace(author, { name, latitude: 60.19, longitude: 24.96, address: TEST_ADDRESS });
  created.push(result.placeId);
  return { author, name, ...result };
}

describe('a Participant adds a Place', () => {
  it('saves it as a submission, waiting for approval, that its author sees', async () => {
    const { author, placeId, outcome, name } = await submitPlace();

    expect(outcome).toBe('submitted');
    expect(await getPlace(author, placeId)).toMatchObject({ id: placeId, name, status: 'pending' });
  });

  it('keeps it from anonymous readers and other Participants, on the map and on its page', async () => {
    const { placeId } = await submitPlace();

    for (const reader of [anonymousClient(), await participantClient()]) {
      expect(await getPlace(reader, placeId)).toBeNull();
      expect((await listPlacesForMap(reader)).map((place) => place.id)).not.toContain(placeId);
    }
  });

  it('shows it on the map to its author and to Organizers, marked as waiting', async () => {
    const { author, placeId, name } = await submitPlace();

    for (const reader of [author, await organizerClient()]) {
      expect(await listPlacesForMap(reader)).toContainEqual({ id: placeId, name, latitude: 60.19, longitude: 24.96, status: 'pending' });
    }
  });

  it('shows it to Organizers, on its page and in their list of submissions', async () => {
    const { placeId, name } = await submitPlace();
    const organizer = await organizerClient();

    expect(await getPlace(organizer, placeId)).toMatchObject({ name, status: 'pending' });
    expect(await listSubmissions(organizer)).toContainEqual({
      kind: 'new-place',
      placeId,
      name,
      address: TEST_ADDRESS,
      image: null,
      submittedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("lists it among its author's own submissions, and not among another Participant's", async () => {
    const mine = await submitPlace();
    const theirs = await submitPlace();

    const listed = (await listSubmissions(mine.author)).map((submission) => submission.placeId);
    expect(listed).toEqual([mine.placeId]);
    expect(listed).not.toContain(theirs.placeId);
    expect(await listSubmissions(anonymousClient())).toEqual([]);
  });
});

describe('a Participant changes their own pending Place while it waits', () => {
  it('and it stays a submission, with the change, still hidden from others', async () => {
    const { author, placeId } = await submitPlace();

    const result = await updatePlace(author, placeId, { name: 'Test: renamed while waiting', seating: true });

    expect(result.outcome).toBe('submitted');
    expect(await getPlace(author, placeId)).toMatchObject({
      name: 'Test: renamed while waiting',
      status: 'pending',
      attributes: { seating: true },
    });
    expect(await getPlace(anonymousClient(), placeId)).toBeNull();
  });

  it("but not someone else's", async () => {
    const { placeId, name } = await submitPlace();

    await expect(updatePlace(await participantClient(), placeId, { name: 'Test: taken over' })).rejects.toThrow(WriteRefused);

    expect((await getPlace(await organizerClient(), placeId))?.name).toBe(name);
  });
});

describe('a Participant cannot write approved data (row-level security)', () => {
  it('cannot insert an approved Place, even by sending the status', async () => {
    const participant = await participantClient();
    const name = `Test: approved by a Participant ${crypto.randomUUID()}`;

    const { error } = await participant
      .from('places')
      .insert({ name, latitude: 60.17, longitude: 24.94, address: TEST_ADDRESS, status: 'approved' });

    expect(error?.code).toBe('42501');
    const { data } = await serviceRoleClient().from('places').select('id').eq('name', name);
    expect(data).toEqual([]);
  });

  it('cannot make their own pending Place approved by updating it', async () => {
    const { author, placeId } = await submitPlace();

    const { error } = await author.from('places').update({ status: 'approved' }).eq('id', placeId);

    expect(error?.code).toBe('42501');
    expect(await getPlace(anonymousClient(), placeId)).toBeNull();
  });

  it('cannot update an approved Place, and it stays as it was', async () => {
    const organizer = await organizerClient();
    const { placeId } = await addPlace(organizer, { name: `Test: approved ${crypto.randomUUID()}`, latitude: 60.21, longitude: 24.9, address: TEST_ADDRESS });
    created.push(placeId);

    // Row-level security skips the row, whatever is sent.
    const { data } = await (await participantClient()).from('places').update({ seating: true }).eq('id', placeId).select('id');

    expect(data).toEqual([]);
    expect((await getPlace(anonymousClient(), placeId))?.attributes.seating).toBeNull();
  });

  it('cannot approve or reject anything, their own submission included', async () => {
    const { author, placeId } = await submitPlace();
    const other = await participantClient();

    for (const participant of [author, other]) {
      await expect(approveSubmission(participant, { kind: 'new-place', placeId })).rejects.toThrow(WriteRefused);
      await expect(rejectSubmission(participant, { kind: 'new-place', placeId })).rejects.toThrow(WriteRefused);
    }
    await expect(approveSubmission(anonymousClient(), { kind: 'new-place', placeId })).rejects.toThrow(WriteRefused);
    expect(await getPlace(author, placeId)).toMatchObject({ status: 'pending' });
  });
});

describe('an Organizer handles a submitted Place', () => {
  it('fixes a mistake in it before approving: it stays pending, seen only by Organizers and its author, and the fixed Place is what joins the map', async () => {
    const { author, placeId } = await submitPlace();
    const organizer = await organizerClient();

    const result = await updatePlace(organizer, placeId, { name: 'Test: fixed by an Organizer', seating: false });

    expect(result.outcome).toBe('submitted');
    for (const reader of [organizer, await organizerClient(), author]) {
      expect(await getPlace(reader, placeId)).toMatchObject({ name: 'Test: fixed by an Organizer', status: 'pending' });
    }
    for (const reader of [anonymousClient(), await participantClient()]) {
      expect(await getPlace(reader, placeId)).toBeNull();
    }

    await approveSubmission(organizer, { kind: 'new-place', placeId });

    expect(await getPlace(anonymousClient(), placeId)).toMatchObject({
      name: 'Test: fixed by an Organizer',
      attributes: { seating: false },
    });
  });

  it('approves it: the Place is on the public map and leaves the list', async () => {
    const { placeId, name } = await submitPlace();
    // One Organizer looks at the list and leaves it; another, who never saw it, approves.
    const first = await organizerClient();
    await listSubmissions(first);
    const second = await organizerClient();

    await approveSubmission(second, { kind: 'new-place', placeId });

    expect(await listPlacesForMap(anonymousClient())).toContainEqual({ id: placeId, name, latitude: 60.19, longitude: 24.96, status: 'approved' });
    expect(await getPlace(anonymousClient(), placeId)).toMatchObject({ status: 'approved' });
    expect((await listSubmissions(first)).map((s) => s.placeId)).not.toContain(placeId);
  });

  it('rejects it: the Place is deleted', async () => {
    const { author, placeId } = await submitPlace();

    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    expect(await getPlace(author, placeId)).toBeNull();
    const { data } = await serviceRoleClient().from('places').select('id').eq('id', placeId);
    expect(data).toEqual([]);
  });

  it('is told when another Organizer has already handled it', async () => {
    const { placeId } = await submitPlace();
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    await expect(approveSubmission(await organizerClient(), { kind: 'new-place', placeId })).rejects.toThrow(SubmissionGone);
    await expect(rejectSubmission(await organizerClient(), { kind: 'new-place', placeId })).rejects.toThrow(SubmissionGone);
  });

  it('cannot approve a Place that another approved Place of the same name stands next to', async () => {
    const name = `Test: twin ${crypto.randomUUID()}`;
    const { placeId } = await submitPlace(name);
    const organizer = await organizerClient();
    const twin = await addPlace(organizer, { name, latitude: 60.1901, longitude: 24.9601, address: TEST_ADDRESS });
    created.push(twin.placeId);

    await expect(approveSubmission(organizer, { kind: 'new-place', placeId })).rejects.toThrow(DuplicatePlace);
    expect(await getPlace(organizer, placeId)).toMatchObject({ status: 'pending' });
  });
});

describe('a submission asked for by an id that is not one', () => {
  it('is no longer waiting, rather than a database error', async () => {
    const organizer = await organizerClient();

    for (const decide of [approveSubmission, rejectSubmission]) {
      await expect(decide(organizer, { kind: 'new-place', placeId: 'not-an-id' })).rejects.toBeInstanceOf(SubmissionGone);
    }
  });
});
