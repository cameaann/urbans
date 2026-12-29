import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { setPlaceImage } from '@/lib/place-image';
import { addPlace, approveSubmission, listSubmissions, rejectSubmission, updatePlace } from '@/lib/place-library';
import { IMAGE_NOT_SAVED_NOTICE, NOT_SAVED_NOTICE, refusedChangeText } from '@/app/(map)/current-person';
import PlacePage from '@/app/(map)/places/[id]/page';
import SubmissionsPage from '@/app/(map)/submissions/page';
import { deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

// The pages read as whoever the session cookies say; here, the client a test puts in.
let signedIn: SupabaseClient;
vi.mock('@/lib/supabase-server', () => ({ sessionClient: async () => signedIn }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

class NotFound extends Error {}
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound('not found');
  },
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
}));

// Reading a Place can be made to fail, as when the database is out of reach for a moment.
let readFails = false;
vi.mock('@/lib/place-library', async (original) => {
  const library = await original<typeof import('@/lib/place-library')>();
  return {
    ...library,
    getPlace: (...args: Parameters<typeof library.getPlace>) =>
      readFails ? Promise.reject(new Error('The database is out of reach.')) : library.getPlace(...args),
  };
});

const created: string[] = [];

beforeEach(() => {
  readFails = false;
});

afterAll(async () => {
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
  await deleteTestUsers();
});

/** A Participant's pending Place, with that Participant signed in. */
async function ownPendingPlace(name = `Test: page ${crypto.randomUUID()}`) {
  signedIn = await participantClient();
  const { placeId } = await addPlace(signedIn, { name, latitude: 60.19, longitude: 24.96, address: 'Testikatu 1, 00100 Helsinki' });
  created.push(placeId);
  return { placeId, name };
}

async function placePage(id: string, notice?: string): Promise<string> {
  const page: ReactElement = await PlacePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ notice }) });
  return renderToStaticMarkup(page);
}

/** The text of rendered markup, as a reader sees it: tags dropped, entities read. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

describe('a Place page opened after a change from its card was refused', () => {
  it('says the change was not saved, above the Place as it is', async () => {
    const { placeId, name } = await ownPendingPlace();

    const text = textOf(await placePage(placeId, NOT_SAVED_NOTICE));

    expect(text).toContain(refusedChangeText({ status: 'pending' }));
    expect(text).toContain(name);
  });

  it('says the change was not saved and the Place is gone, rather than only "not found"', async () => {
    const { placeId } = await ownPendingPlace();
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    const text = textOf(await placePage(placeId, NOT_SAVED_NOTICE));

    expect(text).toContain('Not saved');
    expect(text).toContain(refusedChangeText(null));
  });

  it('is still "not found" for a missing Place opened without the notice', async () => {
    const { placeId } = await ownPendingPlace();
    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    await expect(placePage(placeId)).rejects.toBeInstanceOf(NotFound);
  });
});

describe('a pending edit to an approved Place', () => {
  async function suggestedSeating() {
    const { placeId, name } = await ownPendingPlace();
    await approveSubmission(await organizerClient(), { kind: 'new-place', placeId });
    await updatePlace(signedIn, placeId, { seating: true });
    return { placeId, name, author: signedIn };
  }

  it('is marked on the card for its author, and not for another Participant', async () => {
    const { placeId } = await suggestedSeating();

    expect(textOf(await placePage(placeId))).toContain('New value you suggested: Yes , waiting for approval');

    signedIn = await participantClient();
    expect(textOf(await placePage(placeId))).not.toContain('you suggested');
  });

  it('is in the submissions list with what would change, for an Organizer to approve or reject', async () => {
    const { placeId, name } = await suggestedSeating();
    signedIn = await organizerClient();

    const html = renderToStaticMarkup(await SubmissionsPage({ searchParams: Promise.resolve({}) }));

    expect(html).toContain(`href="/places/${placeId}"`);
    expect(html).toContain(`aria-label="Approve the change to ${name}"`);
    expect(html).toContain(`aria-label="Reject the change to ${name}"`);
    expect(textOf(html)).toContain('Somewhere to sit: Not known yet → to Yes');
  });
});

const submissionsPage = async () => renderToStaticMarkup(await SubmissionsPage({ searchParams: Promise.resolve({}) }));

describe('an address a Participant suggested', () => {
  it('is named as an address in their submissions, and shown next to the old one to an Organizer', async () => {
    const { placeId } = await ownPendingPlace();
    const organizer = await organizerClient();
    await approveSubmission(organizer, { kind: 'new-place', placeId });
    await updatePlace(signedIn, placeId, { address: 'Uusikatu 2, 00100 Helsinki' });

    expect(textOf(await submissionsPage())).toContain(
      'New address you suggested: Uusikatu 2, 00100 Helsinki , waiting for approval',
    );

    signedIn = organizer;
    expect(textOf(await submissionsPage())).toContain('Address: Testikatu 1, 00100 Helsinki → to Uusikatu 2, 00100 Helsinki');
  });
});

describe('a new Place sent with an image', () => {
  it('is one submission with the image in it, and the image is on its card', async () => {
    const { placeId, name } = await ownPendingPlace();
    const bytes = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#7a9ac4' } }).jpeg().toBuffer();
    await setPlaceImage(signedIn, placeId, {
      file: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
      author: 'Mikko',
      consent: true,
    });

    const card = await placePage(placeId);
    expect(card).toContain('/pending-place-images/');
    expect(textOf(card)).not.toContain('you suggested');
    expect(textOf(await placePage(placeId, IMAGE_NOT_SAVED_NOTICE))).not.toContain('was not saved');

    const organizer = await organizerClient();
    signedIn = organizer;
    expect(await placePage(placeId)).toContain('/pending-place-images/');
    const html = await submissionsPage();
    expect(html).toContain(`alt="Suggested image of ${name}"`);
    expect(html).toContain(`aria-label="Approve ${name}"`);
    expect(html).not.toContain(`aria-label="Approve the image of ${name}"`);
    // Rejecting the Place deletes the image and its file too.
    await rejectSubmission(organizer, { kind: 'new-place', placeId });
  });

  it('says so on its page when the image could not be saved', async () => {
    const { placeId } = await ownPendingPlace();

    expect(textOf(await placePage(placeId, IMAGE_NOT_SAVED_NOTICE))).toContain('The Place was added, but its image was not saved.');
  });
});

describe('an image a Participant suggested for an approved Place', () => {
  async function suggestedImage() {
    const { placeId, name } = await ownPendingPlace();
    const organizer = await organizerClient();
    await approveSubmission(organizer, { kind: 'new-place', placeId });
    const bytes = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#7a9ac4' } }).jpeg().toBuffer();
    const file = new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
    await setPlaceImage(signedIn, placeId, { file, author: 'Mikko', consent: true });
    /** Rejecting it deletes its file, so the test leaves none behind. */
    const cleanUp = async () => {
      const image = (await listSubmissions(organizer)).find((s) => s.kind === 'image' && s.placeId === placeId);
      if (image) await rejectSubmission(organizer, image);
    };
    return { placeId, name, organizer, cleanUp };
  }

  it('is marked on the card for its author, and not for another Participant', async () => {
    const { placeId, cleanUp } = await suggestedImage();

    const html = await placePage(placeId);
    expect(textOf(html)).toContain('New image you suggested, by Mikko , waiting for approval');
    expect(html).toContain('/pending-place-images/');

    signedIn = await participantClient();
    expect(await placePage(placeId)).not.toContain('pending-place-images');
    await cleanUp();
  });

  it('is in the submissions list with a preview, for an Organizer to approve or reject', async () => {
    const { name, organizer, cleanUp } = await suggestedImage();

    const own = await submissionsPage();
    expect(own).toContain(`alt="Suggested image of ${name}"`);
    expect(own).not.toContain('Approve the image');

    signedIn = organizer;
    const html = await submissionsPage();
    expect(html).toContain(`alt="Suggested image of ${name}"`);
    expect(html).toContain(`aria-label="Approve the image of ${name}"`);
    expect(html).toContain(`aria-label="Reject the image of ${name}"`);
    await cleanUp();
  });
});

describe('the submissions list after an approval refused as a second copy of a Place', () => {
  async function refusedApproval() {
    const { placeId, name } = await ownPendingPlace();
    signedIn = await organizerClient();
    const page: ReactElement = await SubmissionsPage({
      searchParams: Promise.resolve({ notice: 'already-on-map', existing: placeId }),
    });
    return { html: renderToStaticMarkup(page), placeId, name };
  }

  it('links to the Place already on the map, named as the database names it', async () => {
    const { html, placeId, name } = await refusedApproval();

    expect(html).toContain(`href="/places/${placeId}"`);
    expect(textOf(html)).toContain(`Open ${name}`);
    expect(textOf(html)).toContain('a Place of the same name is already on the map');
  });

  it('still shows the list and the notice, without the link, if that Place cannot be read', async () => {
    readFails = true;

    const { html } = await refusedApproval();

    expect(textOf(html)).toContain('a Place of the same name is already on the map');
    expect(textOf(html)).not.toContain('Open ');
  });
});

describe('the pencil for Past meetups', () => {
  const PENCIL = 'aria-label="Edit Past meetups"';

  it('is there only for an Organizer, and only at an approved Place', async () => {
    const { placeId } = await ownPendingPlace();
    const participant = signedIn;
    const organizer = await organizerClient();

    signedIn = organizer;
    expect(await placePage(placeId)).not.toContain(PENCIL);

    await approveSubmission(organizer, { kind: 'new-place', placeId });
    expect(await placePage(placeId)).toContain(PENCIL);

    signedIn = participant;
    expect(await placePage(placeId)).not.toContain(PENCIL);
  });
});
