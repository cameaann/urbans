import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPlace,
  approveSubmission,
  getPlace,
  rejectSubmission,
  type PlaceFormValues,
} from '@/lib/place-library';
import { CHANGES_NOT_SAVED, NOT_SAVED_NOTICE, refusedChangeText, SAVE_FAILED } from '@/app/(map)/current-person';
import { addPlaceAction, editPlaceAction, setPlaceAttributeAction } from '@/app/(map)/places/actions';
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
  it('is told only Organizers change it now, if it was approved, and keeps what they typed', async () => {
    const { placeId, name } = await ownPendingPlace();
    await approveSubmission(await organizerClient(), { kind: 'new-place', placeId });

    const result = await editPlaceAction(placeId, openedWith(name), NO_FORM_YET, editForm(`${name} renamed`));

    expect(result.error).toBe(refusedChangeText({ status: 'approved' }));
    expect(result.typed?.name).toBe(`${name} renamed`);
    expect((await getPlace(signedIn, placeId))?.name).toBe(name);
  });

  it('is told it is no longer here, if it was rejected', async () => {
    const { placeId, name } = await ownPendingPlace();
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    const result = await editPlaceAction(placeId, openedWith(name), NO_FORM_YET, editForm(`${name} renamed`));

    expect(result.error).toBe(refusedChangeText(null));
  });

  it('still gets the form back, with what they typed, if reading the Place again fails', async () => {
    const { placeId, name } = await ownPendingPlace();
    await approveSubmission(await organizerClient(), { kind: 'new-place', placeId });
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

  it('sees the approved Place again, told the change was not saved, if an Organizer approved it meanwhile', async () => {
    const { placeId } = await ownPendingPlace();
    await approveSubmission(await organizerClient(), { kind: 'new-place', placeId });

    expect(await whereSent(setPlaceAttributeAction(placeId, attributeForm('rainShelter', 'yes')))).toBe(
      `/places/${placeId}?notice=${NOT_SAVED_NOTICE}`,
    );
    expect((await getPlace(signedIn, placeId))?.attributes.rainShelter).toBeNull();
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
