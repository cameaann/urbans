import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import {
  addPlace,
  approveSubmission,
  DuplicatePlace,
  getPlace,
  listSubmissions,
  pendingEditBy,
  rejectSubmission,
  SubmissionGone,
  updatePlace,
  WriteRefused,
  type EditSubmission,
  type PlaceChange,
} from '@/lib/place-library';
import { signedInPerson } from '@/lib/people';
import { anonymousClient, deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

const created: string[] = [];

afterAll(async () => {
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
  await deleteTestUsers();
});

const ADDRESS = 'Testikatu 1, 00100 Helsinki';

async function approvedPlace(name = `Test: edited ${crypto.randomUUID()}`) {
  const { placeId } = await addPlace(await organizerClient(), { name, latitude: 60.19, longitude: 24.96, address: ADDRESS });
  created.push(placeId);
  return { placeId, name };
}

/** The one edit this Participant has waiting; fails if there is not exactly one. */
async function onlyEditOf(author: SupabaseClient): Promise<EditSubmission> {
  const submissions = await listSubmissions(author);
  expect(submissions).toHaveLength(1);
  if (submissions[0].kind !== 'edit') throw new Error('The submission is not an edit.');
  return submissions[0];
}

/** An approved Place with a Participant's edit to it waiting. */
async function suggested(change: PlaceChange, place?: { placeId: string; name: string }) {
  const { placeId, name } = place ?? (await approvedPlace());
  const author = await participantClient();
  const { outcome } = await updatePlace(author, placeId, change);
  return { placeId, name, author, outcome, edit: await onlyEditOf(author) };
}

describe('a Participant changes an approved Place', () => {
  it('saves only the changed fields as a submission, and readers keep seeing the current values', async () => {
    const { placeId, name, author, outcome, edit } = await suggested({ name: 'Test: suggested name', seating: true });

    expect(outcome).toBe('submitted');
    expect(edit).toMatchObject({ placeId, name, current: { name, attributes: { seating: null } } });
    expect(edit.change).toEqual({ name: 'Test: suggested name', seating: true });
    for (const reader of [anonymousClient(), await participantClient(), author, await organizerClient()]) {
      expect(await getPlace(reader, placeId)).toMatchObject({ name, attributes: { seating: null } });
    }
  });

  it('is seen by its author and by every Organizer, and by no one else', async () => {
    const { placeId, author, edit } = await suggested({ seating: true });
    const authorId = (await signedInPerson(author))!.id;

    expect(await pendingEditBy(author, authorId, placeId)).toEqual({ seating: true });
    for (const organizer of [await organizerClient(), await organizerClient()]) {
      expect(await listSubmissions(organizer)).toContainEqual(edit);
    }
    for (const reader of [anonymousClient(), await participantClient()]) {
      const { data } = await reader.from('place_edits').select('id').eq('id', edit.editId);
      expect(data).toEqual([]);
      expect((await listSubmissions(reader)).map((s) => s.placeId)).not.toContain(placeId);
    }
  });

  it('joins a second change to the one that waits: a field given again takes the new value', async () => {
    const { placeId, author } = await suggested({ seating: true, description: 'Windy.' });

    await updatePlace(author, placeId, { seating: false, rainShelter: true });

    expect((await onlyEditOf(author)).change).toEqual({ seating: false, rainShelter: true, description: 'Windy.' });
  });

  it('keeps both of two changes sent at the same moment', async () => {
    const { placeId } = await approvedPlace();
    const author = await participantClient();

    await Promise.all([updatePlace(author, placeId, { seating: true }), updatePlace(author, placeId, { rainShelter: false })]);

    expect((await onlyEditOf(author)).change).toEqual({ seating: true, rainShelter: false });
  });

  it('drops a field set back to what the Place has, and the whole edit when nothing is left', async () => {
    const { placeId, author } = await suggested({ seating: true, latitude: 60.2, longitude: 24.96 });

    // The point is one thing: moved in one coordinate only, both are kept.
    expect((await onlyEditOf(author)).change).toEqual({ seating: true, latitude: 60.2, longitude: 24.96 });

    await updatePlace(author, placeId, { seating: null });
    expect((await onlyEditOf(author)).change).toEqual({ latitude: 60.2, longitude: 24.96 });

    await updatePlace(author, placeId, { latitude: 60.19, longitude: 24.96 });
    expect(await listSubmissions(author)).toEqual([]);
  });

  it('keeps each person’s edit apart', async () => {
    const place = await approvedPlace();
    const first = await suggested({ seating: true }, place);
    const second = await suggested({ seating: false }, place);

    expect(first.edit.editId).not.toBe(second.edit.editId);
    expect((await onlyEditOf(first.author)).change).toEqual({ seating: true });
  });
});

describe('what the database refuses about pending edits, whatever the app sends', () => {
  it('a change by someone not signed in, and one to a Place that is missing or not theirs to see', async () => {
    const { placeId } = await approvedPlace();
    const pending = await addPlace(await participantClient(), {
      name: `Test: waiting ${crypto.randomUUID()}`, latitude: 60.19, longitude: 24.96, address: ADDRESS,
    });
    created.push(pending.placeId);

    await expect(updatePlace(anonymousClient(), placeId, { seating: true })).rejects.toThrow(WriteRefused);
    const { error: anonymous } = await anonymousClient().rpc('suggest_place_edit', { place_id: placeId, changes: { seating: true } });
    expect(anonymous?.code).toBe('42501');
    for (const id of [pending.placeId, crypto.randomUUID()]) {
      await expect(updatePlace(await participantClient(), id, { seating: true })).rejects.toThrow(WriteRefused);
    }
  });

  it('writing the table directly', async () => {
    const { placeId, author, edit } = await suggested({ seating: true });

    const insert = await author.from('place_edits').insert({ place_id: placeId, changes: { seating: false } });
    const update = await author.from('place_edits').update({ changes: { seating: false } }).eq('id', edit.editId);
    const remove = await author.from('place_edits').delete().eq('id', edit.editId);

    expect([insert, update, remove].map(({ error }) => error?.code)).toEqual(['42501', '42501', '42501']);
  });

  it('a change to a field people do not edit, or one that could not be a Place', async () => {
    const { placeId } = await approvedPlace();
    const participant = await participantClient();

    for (const changes of [
      { status: 'pending' }, { image_path: 'x' }, { created_by: null }, { name: '  ' }, { name: null }, { address: null },
      { latitude: 91 }, { longitude: null }, ['name'], null,
    ]) {
      const { error } = await participant.rpc('suggest_place_edit', { place_id: placeId, changes });
      expect(error, JSON.stringify(changes)).not.toBeNull();
    }
    expect(await listSubmissions(participant)).toEqual([]);
  });

  it('a Participant approving or rejecting an edit, their own included', async () => {
    const { placeId, author, edit } = await suggested({ seating: true });

    for (const person of [author, await participantClient(), anonymousClient()]) {
      await expect(approveSubmission(person, edit)).rejects.toThrow(WriteRefused);
      await expect(rejectSubmission(person, edit)).rejects.toThrow(WriteRefused);
    }
    expect((await getPlace(anonymousClient(), placeId))?.attributes.seating).toBeNull();
    expect(await onlyEditOf(author)).toEqual(edit);
  });
});

describe('an Organizer handles a pending edit', () => {
  it('approves it: only its own fields change, a newer change to another field stays', async () => {
    const { placeId, name, author, edit } = await suggested({ seating: true, description: 'By the water.' });
    const organizer = await organizerClient();
    await updatePlace(organizer, placeId, { rainShelter: false, transportStop: true });

    await approveSubmission(organizer, edit);

    expect(await getPlace(anonymousClient(), placeId)).toMatchObject({
      name,
      address: ADDRESS,
      point: { latitude: 60.19, longitude: 24.96 },
      description: 'By the water.',
      status: 'approved',
      attributes: { indoorOutdoor: null, rainShelter: false, seating: true, toiletOrCafe: null, transportStop: true },
    });
    expect(await listSubmissions(author)).toEqual([]);
  });

  it('approves every field an edit can have, "not known yet" and no description included', async () => {
    const { placeId } = await approvedPlace();
    const organizer = await organizerClient();
    await updatePlace(organizer, placeId, { seating: true, description: 'Old.' });
    const change: PlaceChange = {
      name: `Test: all new ${crypto.randomUUID()}`, address: 'Uusikatu 2, 00200 Helsinki', latitude: 60.2, longitude: 25.01,
      description: null, indoorOutdoor: 'indoor', rainShelter: true, seating: null, toiletOrCafe: false, transportStop: true,
    };
    const author = await participantClient();
    await updatePlace(author, placeId, change);

    await approveSubmission(organizer, await onlyEditOf(author));

    const { name, address, latitude, longitude, description, ...attributes } = change;
    expect(await getPlace(anonymousClient(), placeId)).toMatchObject({
      name, address, description, point: { latitude, longitude }, attributes,
    });
  });

  it('of two edits to one field, the one approved last wins, whichever was suggested first', async () => {
    const place = await approvedPlace();
    const earlier = await suggested({ seating: true, rainShelter: true }, place);
    const later = await suggested({ seating: false }, place);

    await approveSubmission(await organizerClient(), later.edit);
    await approveSubmission(await organizerClient(), earlier.edit);

    expect((await getPlace(anonymousClient(), place.placeId))?.attributes).toMatchObject({ seating: true, rainShelter: true });
  });

  it('rejects it: the edit is deleted and the Place stays as it was', async () => {
    const { placeId, author, edit } = await suggested({ seating: true });
    const before = await getPlace(anonymousClient(), placeId);

    await rejectSubmission(await organizerClient(), edit);

    expect(await listSubmissions(author)).toEqual([]);
    expect(await getPlace(anonymousClient(), placeId)).toEqual(before);
  });

  it('is told when another Organizer has already handled it', async () => {
    const { edit } = await suggested({ seating: true });
    await approveSubmission(await organizerClient(), edit);

    await expect(approveSubmission(await organizerClient(), edit)).rejects.toThrow(SubmissionGone);
    await expect(rejectSubmission(await organizerClient(), edit)).rejects.toThrow(SubmissionGone);
  });

  it('cannot approve or reject an edit its author has changed since they saw it', async () => {
    const { placeId, author, edit } = await suggested({ seating: true });
    await updatePlace(author, placeId, { name: 'Test: slipped in' });

    await expect(approveSubmission(await organizerClient(), edit)).rejects.toThrow(SubmissionGone);
    await expect(rejectSubmission(await organizerClient(), edit)).rejects.toThrow(SubmissionGone);

    expect((await getPlace(anonymousClient(), placeId))?.attributes.seating).toBeNull();
    expect((await onlyEditOf(author)).change).toEqual({ seating: true, name: 'Test: slipped in' });
  });

  it('cannot approve a rename that would make a second copy of a Place close by; the edit still waits', async () => {
    const twin = await approvedPlace();
    const { placeId, name, author, edit } = await suggested({ name: twin.name });

    await expect(approveSubmission(await organizerClient(), edit)).rejects.toThrow(DuplicatePlace);

    expect((await getPlace(anonymousClient(), placeId))?.name).toBe(name);
    expect(await onlyEditOf(author)).toEqual(edit);
  });
});
