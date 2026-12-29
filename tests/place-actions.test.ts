import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPlace,
  approveSubmission,
  getPlace,
  listSubmissions,
  PLACE_IMAGES_BUCKET,
  rejectSubmission,
  type PlaceFormValues,
} from '@/lib/place-library';
import {
  CHANGES_NOT_SAVED,
  ONLY_ORGANIZERS_EDIT_PAST_MEETUPS,
  ONLY_ORGANIZERS_REMOVE_IMAGES,
  refusedChangeText,
  SAVE_FAILED,
} from '@/app/(map)/current-person';
import { NEEDS_CONSENT } from '@/lib/place-image';
import {
  addPastMeetupAction,
  addPlaceAction,
  approveSubmissionAction,
  deletePastMeetupAction,
  editPlaceAction,
  setPlaceAttributeAction,
} from '@/app/(map)/places/actions';
import { deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

// The actions act as whoever the session cookies say; here, the client a test puts in.
let signedIn: SupabaseClient;
vi.mock('@/lib/supabase-server', () => ({ sessionClient: async () => signedIn }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

/** What `redirect` throws here, so a test can see where an action sent the person. */
class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirected to ${to}`);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

// Reading the Place again can be made to fail, as when the database is out of reach for a moment.
let rereadFails = false;
// Adding can be made to fail the same way, for a reason that is not a refusal.
let addFails = false;
vi.mock('@/lib/place-library', async (original) => {
  const library = await original<typeof import('@/lib/place-library')>();
  return {
    ...library,
    getPlace: (...args: Parameters<typeof library.getPlace>) =>
      rereadFails ? Promise.reject(new Error('The database is out of reach.')) : library.getPlace(...args),
    addPlace: (...args: Parameters<typeof library.addPlace>) =>
      addFails ? Promise.reject(new Error('The database is out of reach.')) : library.addPlace(...args),
  };
});

const created: string[] = [];

beforeEach(() => {
  rereadFails = false;
  addFails = false;
});

afterAll(async () => {
  const admin = serviceRoleClient();
  for (const placeId of created) {
    const { data } = await admin.storage.from(PLACE_IMAGES_BUCKET).list(placeId);
    if (data?.length) await admin.storage.from(PLACE_IMAGES_BUCKET).remove(data.map((file) => `${placeId}/${file.name}`));
  }
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
  await deleteTestUsers();
});

const ADDRESS = 'Testikatu 1, 00100 Helsinki';

/** A Participant's pending Place, with that Participant signed in. */
async function ownPendingPlace() {
  signedIn = await participantClient();
  const name = `Test: action ${crypto.randomUUID()}`;
  const { placeId } = await addPlace(signedIn, { name, latitude: 60.19, longitude: 24.96, address: ADDRESS });
  created.push(placeId);
  return { placeId, name };
}

/** What the edit form showed when it was opened for a new Place, which has no attributes yet. */
function openedWith(name: string): PlaceFormValues {
  return {
    name,
    address: ADDRESS,
    description: null,
    latitude: 60.19,
    longitude: 24.96,
    attributes: { indoorOutdoor: null, rainShelter: null, seating: null, toiletOrCafe: null, transportStop: null },
  };
}

/** The edit form as sent, with a new name typed in. */
function editForm(name: string): FormData {
  const form = new FormData();
  for (const [field, value] of Object.entries({ name, address: ADDRESS, description: '', latitude: '60.19', longitude: '24.96' })) {
    form.set(field, value);
  }
  for (const attribute of ['indoorOutdoor', 'rainShelter', 'seating', 'toiletOrCafe', 'transportStop']) form.set(attribute, 'unknown');
  return form;
}

function attributeForm(attribute: string, value: string): FormData {
  const form = new FormData();
  form.set('attribute', attribute);
  form.set('value', value);
  return form;
}

/** Where the action sent the person; fails if it did not send them anywhere. */
async function whereSent(action: Promise<unknown>): Promise<string> {
  const error = await action.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof Redirected)) throw error ?? new Error('The action did not redirect.');
  return error.to;
}

const NO_FORM_YET = { error: null };

describe('a Participant saves the edit form of their pending Place after an Organizer decided on it', () => {
  it('has their changes saved as a suggestion, if it was approved', async () => {
    const { placeId, name } = await ownPendingPlace();
    await approveSubmission(await organizerClient(), { kind: 'new-place', placeId });

    expect(await whereSent(editPlaceAction(placeId, openedWith(name), NO_FORM_YET, editForm(`${name} renamed`)))).toBe(
      `/places/${placeId}`,
    );

    expect((await getPlace(signedIn, placeId))?.name).toBe(name);
    expect(await listSubmissions(signedIn)).toMatchObject([{ kind: 'edit', placeId, change: { name: `${name} renamed` } }]);
  });

  it('is told it is no longer here, if it was rejected', async () => {
    const { placeId, name } = await ownPendingPlace();
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    const result = await editPlaceAction(placeId, openedWith(name), NO_FORM_YET, editForm(`${name} renamed`));

    expect(result.error).toBe(refusedChangeText(null));
  });

  it('still gets the form back, with what they typed, if reading the Place again fails', async () => {
    const { placeId, name } = await ownPendingPlace();
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });
    rereadFails = true;

    const result = await editPlaceAction(placeId, openedWith(name), NO_FORM_YET, editForm(`${name} renamed`));

    expect(result.error).toBe(CHANGES_NOT_SAVED);
    expect(result.typed?.name).toBe(`${name} renamed`);
  });
});

describe('a Participant sets an attribute on their pending Place from its card', () => {
  it('saves it while the Place waits, staying on its card', async () => {
    const { placeId } = await ownPendingPlace();

    await setPlaceAttributeAction(placeId, attributeForm('rainShelter', 'yes'));

    expect((await getPlace(signedIn, placeId))?.attributes.rainShelter).toBe(true);
  });

  it('is sent to their submissions, told why, if an Organizer rejected it meanwhile', async () => {
    const { placeId } = await ownPendingPlace();
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    expect(await whereSent(setPlaceAttributeAction(placeId, attributeForm('rainShelter', 'yes')))).toBe('/submissions?notice=gone');
  });

  it('has it saved as a suggestion, if an Organizer approved the Place meanwhile', async () => {
    const { placeId } = await ownPendingPlace();
    await approveSubmission(await organizerClient(), { kind: 'new-place', placeId });

    await setPlaceAttributeAction(placeId, attributeForm('rainShelter', 'yes'));

    expect((await getPlace(signedIn, placeId))?.attributes.rainShelter).toBeNull();
    expect(await listSubmissions(signedIn)).toMatchObject([{ kind: 'edit', placeId, change: { rainShelter: true } }]);
  });
});

describe('an Organizer approves a pending edit from the submissions list', () => {
  it('has it applied, and is told to look again when it no longer waits as they saw it', async () => {
    const { placeId } = await ownPendingPlace();
    const organizer = await organizerClient();
    await approveSubmission(organizer, { kind: 'new-place', placeId });
    await setPlaceAttributeAction(placeId, attributeForm('seating', 'yes'));
    const [edit] = await listSubmissions(signedIn);
    if (edit.kind !== 'edit') throw new Error('The submission is not an edit.');
    signedIn = organizer;

    expect(await whereSent(approveSubmissionAction(edit))).toBe('/submissions');
    expect((await getPlace(signedIn, placeId))?.attributes.seating).toBe(true);
    expect(await whereSent(approveSubmissionAction(edit))).toBe('/submissions?notice=edit-changed');
  });
});

describe('a Participant adds a Place while the database fails for a moment', () => {
  it('gets the form back, with what they typed, and a word to try again', async () => {
    signedIn = await participantClient();
    addFails = true;
    const form = new FormData();
    for (const [field, value] of Object.entries({ name: 'Test: lost?', address: ADDRESS, latitude: '60.19', longitude: '24.96' })) {
      form.set(field, value);
    }

    const result = await addPlaceAction(NO_FORM_YET, form);

    expect(result.error).toBe(SAVE_FAILED);
    expect(result.typed).toMatchObject({ name: 'Test: lost?', address: ADDRESS });
  });
});

/** An approved Place, with an Organizer signed in. */
async function placeOfOrganizer() {
  signedIn = await organizerClient();
  const name = `Test: action image ${crypto.randomUUID()}`;
  const { placeId } = await addPlace(signedIn, { name, latitude: 60.19, longitude: 24.96, address: ADDRESS });
  created.push(placeId);
  return { placeId, name };
}

async function photo(): Promise<Blob> {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#c49a7a' } }).jpeg().toBuffer();
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

/** The edit form with a new image chosen in its image slot. */
async function withImage(form: FormData, author: string, consent: boolean): Promise<FormData> {
  form.set('image', await photo());
  form.set('image-author', author);
  if (consent) form.set('image-consent', 'yes');
  return form;
}

describe('an Organizer saves the edit form with the image chosen in it', () => {
  it('saves the image with its author, and the other changes, with one Save', async () => {
    const { placeId, name } = await placeOfOrganizer();

    const form = await withImage(editForm(`${name} renamed`), 'Anna', true);
    expect(await whereSent(editPlaceAction(placeId, openedWith(name), NO_FORM_YET, form))).toBe(`/places/${placeId}`);

    const place = await getPlace(signedIn, placeId);
    expect(place?.name).toBe(`${name} renamed`);
    expect(place?.image?.author).toBe('Anna');
  });

  it('saves nothing without the confirmation, and keeps what was typed', async () => {
    const { placeId, name } = await placeOfOrganizer();

    const form = await withImage(editForm(`${name} renamed`), 'Anna', false);
    const result = await editPlaceAction(placeId, openedWith(name), NO_FORM_YET, form);

    expect(result.error).toBe(NEEDS_CONSENT);
    expect(result.typed).toMatchObject({ name: `${name} renamed`, imageAuthor: 'Anna' });
    const place = await getPlace(signedIn, placeId);
    expect(place?.name).toBe(name);
    expect(place?.image).toBeNull();
  });

  it('removes the image when the form says so', async () => {
    const { placeId, name } = await placeOfOrganizer();
    await whereSent(editPlaceAction(placeId, openedWith(name), NO_FORM_YET, await withImage(editForm(name), 'Anna', true)));

    const form = editForm(name);
    form.set('image-remove', 'yes');
    await whereSent(editPlaceAction(placeId, openedWith(name), NO_FORM_YET, form));

    expect((await getPlace(signedIn, placeId))?.image).toBeNull();
  });
});

describe('a Participant adds a Place with an image', () => {
  function newPlaceForm(name: string): FormData {
    const form = new FormData();
    for (const [field, value] of Object.entries({ name, address: ADDRESS, latitude: '60.19', longitude: '24.96' })) form.set(field, value);
    return form;
  }

  it('sends both as one submission, which an Organizer approves at once', async () => {
    signedIn = await participantClient();
    const name = `Test: action ${crypto.randomUUID()}`;

    const sent = await whereSent(addPlaceAction(NO_FORM_YET, await withImage(newPlaceForm(name), 'Anna', true)));

    const submissions = await listSubmissions(signedIn);
    expect(submissions).toMatchObject([{ kind: 'new-place', name, image: { imageAuthor: 'Anna', current: null } }]);
    const [submission] = submissions;
    created.push(submission.placeId);
    expect(sent).toBe(`/places/${submission.placeId}`);

    signedIn = await organizerClient();
    // The list as it was before the image: the Place still waits, so they are told to look again.
    const unseen = approveSubmissionAction({ kind: 'new-place', placeId: submission.placeId });
    expect(await whereSent(unseen)).toBe('/submissions?notice=edit-changed');
    if (submission.kind !== 'new-place') throw new Error('The submission is not a new Place.');
    const seen = approveSubmissionAction({ kind: 'new-place', placeId: submission.placeId, imageId: submission.image!.imageId });
    expect(await whereSent(seen)).toBe('/submissions');
    expect(await getPlace(signedIn, submission.placeId)).toMatchObject({ status: 'approved', image: { author: 'Anna' } });
  });

  it('adds nothing without the confirmation, and keeps what was typed', async () => {
    signedIn = await participantClient();
    const name = `Test: action ${crypto.randomUUID()}`;

    const result = await addPlaceAction(NO_FORM_YET, await withImage(newPlaceForm(name), 'Anna', false));

    expect(result.error).toBe(NEEDS_CONSENT);
    expect(result.typed).toMatchObject({ name, imageAuthor: 'Anna' });
    expect(await listSubmissions(signedIn)).toEqual([]);
  });
});

describe('a Participant sends an image with the edit form of their pending Place', () => {
  it('is saved with the other changes, the image as part of the same submission', async () => {
    const { placeId, name } = await ownPendingPlace();

    const form = await withImage(editForm(`${name} renamed`), 'Anna', true);
    expect(await whereSent(editPlaceAction(placeId, openedWith(name), NO_FORM_YET, form))).toBe(`/places/${placeId}`);

    expect(await getPlace(signedIn, placeId)).toMatchObject({ name: `${name} renamed`, image: null });
    expect(await listSubmissions(signedIn)).toMatchObject([
      { kind: 'new-place', placeId, image: { imageAuthor: 'Anna' } },
    ]);
    // Rejecting the Place deletes the waiting image and its file too.
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });
  });

  it('cannot remove an image, and is told so', async () => {
    const { placeId, name } = await ownPendingPlace();

    const form = editForm(`${name} renamed`);
    form.set('image-remove', 'yes');
    const result = await editPlaceAction(placeId, openedWith(name), NO_FORM_YET, form);

    expect(result.error).toBe(ONLY_ORGANIZERS_REMOVE_IMAGES);
    expect((await getPlace(signedIn, placeId))?.name).toBe(name);
  });
});

describe('Past meetups from the card', () => {
  async function approvedPlace() {
    const { placeId } = await ownPendingPlace();
    await approveSubmission(await organizerClient(), { kind: 'new-place', placeId });
    return placeId;
  }

  function meetupForm(date: string, link = ''): FormData {
    const form = new FormData();
    form.set('date', date);
    form.set('instagram-url', link);
    return form;
  }

  it('are added and deleted by an Organizer, and the same date twice is refused with what was typed', async () => {
    const placeId = await approvedPlace();
    signedIn = await organizerClient();

    expect(await addPastMeetupAction(placeId, NO_FORM_YET, meetupForm('2025-08-23'))).toEqual({ error: null });
    expect((await getPlace(signedIn, placeId))?.pastMeetups).toEqual([{ date: '2025-08-23', instagramUrl: null }]);

    const link = 'https://www.instagram.com/p/abc/';
    expect(await addPastMeetupAction(placeId, NO_FORM_YET, meetupForm('2025-08-23', link))).toEqual({
      error: 'The meetup on 23 Aug 2025 is already recorded here.',
      typed: { date: '2025-08-23', instagramUrl: link },
    });

    expect(await deletePastMeetupAction(placeId, '2025-08-23')).toBeNull();
    expect((await getPlace(signedIn, placeId))?.pastMeetups).toEqual([]);
  });

  it('are refused to a Participant, who is told why', async () => {
    const placeId = await approvedPlace();

    expect((await addPastMeetupAction(placeId, NO_FORM_YET, meetupForm('2025-08-23'))).error).toBe(
      ONLY_ORGANIZERS_EDIT_PAST_MEETUPS,
    );
    expect(await deletePastMeetupAction(placeId, '2025-08-23')).toBe(ONLY_ORGANIZERS_EDIT_PAST_MEETUPS);
  });
});
