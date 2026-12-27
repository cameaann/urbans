import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { InvalidPlaceImage, NEEDS_AUTHOR, NEEDS_CONSENT, removePlaceImage, setPlaceImage } from '@/lib/place-image';
import { addPlace, getPlace, PLACE_IMAGES_BUCKET, rejectSubmission, WriteRefused } from '@/lib/place-library';
import { anonymousClient, deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

const created: string[] = [];

afterAll(async () => {
  const admin = serviceRoleClient();
  for (const placeId of created) {
    const files = await filesOf(placeId);
    if (files.length) await admin.storage.from(PLACE_IMAGES_BUCKET).remove(files);
  }
  if (created.length) await admin.from('places').delete().in('id', created);
  await deleteTestUsers();
});

/** An approved Place, added by an Organizer, who is signed in on the client returned. */
async function placeWithOrganizer() {
  const organizer = await organizerClient();
  const { placeId } = await addPlace(organizer, {
    name: `Test: image ${crypto.randomUUID()}`,
    latitude: 60.17,
    longitude: 24.94,
    address: 'Testikatu 1, 00100 Helsinki',
  });
  created.push(placeId);
  return { organizer, placeId };
}

async function photo(width = 1200, height = 900): Promise<Blob> {
  const bytes = await sharp({ create: { width, height, channels: 3, background: '#c49a7a' } }).jpeg().toBuffer();
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

/** The stored files of a Place, as paths in the bucket; read with the service key. */
async function filesOf(placeId: string): Promise<string[]> {
  const { data, error } = await serviceRoleClient().storage.from(PLACE_IMAGES_BUCKET).list(placeId);
  if (error) throw error;
  return data.map((file) => `${placeId}/${file.name}`);
}

describe('an Organizer adds a Place image', () => {
  it('shows at once, with its author, to everyone', async () => {
    const { organizer, placeId } = await placeWithOrganizer();

    await setPlaceImage(organizer, placeId, { file: await photo(), author: '  Anna  ', consent: true });

    const place = await getPlace(anonymousClient(), placeId);
    expect(place?.image?.author).toBe('Anna');
    const response = await fetch(place!.image!.url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
  });

  it('is stored reduced', async () => {
    const { organizer, placeId } = await placeWithOrganizer();

    await setPlaceImage(organizer, placeId, { file: await photo(4000, 3000), author: 'Anna', consent: true });

    const response = await fetch((await getPlace(anonymousClient(), placeId))!.image!.url);
    expect(await sharp(Buffer.from(await response.arrayBuffer())).metadata()).toMatchObject({ width: 1600, height: 1200 });
  });

  it('is refused without the author, and nothing is stored', async () => {
    const { organizer, placeId } = await placeWithOrganizer();

    const upload = setPlaceImage(organizer, placeId, { file: await photo(), author: '   ', consent: true });

    await expect(upload).rejects.toThrow(InvalidPlaceImage);
    await expect(upload).rejects.toThrow(NEEDS_AUTHOR);
    expect((await getPlace(anonymousClient(), placeId))?.image).toBeNull();
    expect(await filesOf(placeId)).toEqual([]);
  });

  it('is refused without the confirmation, and nothing is stored', async () => {
    const { organizer, placeId } = await placeWithOrganizer();

    const upload = setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: false });

    await expect(upload).rejects.toThrow(NEEDS_CONSENT);
    expect((await getPlace(anonymousClient(), placeId))?.image).toBeNull();
    expect(await filesOf(placeId)).toEqual([]);
  });

  it('is refused by the database too without the confirmation, even when the app is gone around', async () => {
    const { organizer, placeId } = await placeWithOrganizer();

    const { error } = await organizer.rpc('set_place_image', {
      place_id: placeId,
      new_path: `${placeId}/made-up.jpg`,
      author: 'Anna',
      author_consent: false,
    });

    expect(error?.code).toBe('23514');
  });

  it('cannot be kept without its author or the confirmation: the database checks', async () => {
    const { placeId } = await placeWithOrganizer();

    const { error } = await serviceRoleClient().from('places').update({ image_path: `${placeId}/x.jpg` }).eq('id', placeId);

    expect(error?.code).toBe('23514');
  });

  it('replacing it deletes the old file', async () => {
    const { organizer, placeId } = await placeWithOrganizer();
    await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });
    const [first] = await filesOf(placeId);

    await setPlaceImage(organizer, placeId, { file: await photo(600, 800), author: 'Mikko', consent: true });

    const files = await filesOf(placeId);
    expect(files).toHaveLength(1);
    expect(files).not.toContain(first);
    expect((await getPlace(anonymousClient(), placeId))?.image?.author).toBe('Mikko');
  });
});

describe('an Organizer removes a Place image', () => {
  it('deletes its file, and the card shows no image', async () => {
    const { organizer, placeId } = await placeWithOrganizer();
    await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });

    await removePlaceImage(organizer, placeId);

    expect((await getPlace(anonymousClient(), placeId))?.image).toBeNull();
    expect(await filesOf(placeId)).toEqual([]);
  });
});

describe('a rejected Place is deleted with its image (ADR-0009)', () => {
  it('its file is deleted too', async () => {
    const participant = await participantClient();
    const { placeId } = await addPlace(participant, {
      name: `Test: pending with image ${crypto.randomUUID()}`,
      latitude: 60.18,
      longitude: 24.95,
      address: 'Testikatu 1, 00100 Helsinki',
    });
    created.push(placeId);
    const organizer = await organizerClient();
    await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });
    expect(await filesOf(placeId)).toHaveLength(1);

    await rejectSubmission(organizer, { kind: 'new-place', placeId });

    expect(await filesOf(placeId)).toEqual([]);
  });
});

describe('only an Organizer changes a Place image', () => {
  it('a Participant cannot remove it', async () => {
    const { organizer, placeId } = await placeWithOrganizer();
    await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });

    await expect(removePlaceImage(await participantClient(), placeId)).rejects.toThrow(WriteRefused);

    expect((await getPlace(anonymousClient(), placeId))?.image?.author).toBe('Anna');
    expect(await filesOf(placeId)).toHaveLength(1);
  });

  it('a reader with no login cannot remove it', async () => {
    const { organizer, placeId } = await placeWithOrganizer();
    await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });

    await expect(removePlaceImage(anonymousClient(), placeId)).rejects.toThrow(WriteRefused);
    expect(await filesOf(placeId)).toHaveLength(1);
  });

  it('a Participant cannot set one directly, in the database or in the public bucket', async () => {
    const { placeId } = await placeWithOrganizer();
    const participant = await participantClient();
    const path = `${placeId}/made-up.jpg`;

    const upload = await participant.storage.from(PLACE_IMAGES_BUCKET).upload(path, await photo(), { contentType: 'image/jpeg' });
    const set = await participant.rpc('set_place_image', { place_id: placeId, new_path: path, author: 'Anna', author_consent: true });

    expect(upload.error).not.toBeNull();
    expect(set.error?.code).toBe('42501');
    expect(await filesOf(placeId)).toEqual([]);
  });

  it('a Participant cannot delete the file in storage directly either', async () => {
    const { organizer, placeId } = await placeWithOrganizer();
    await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });

    await (await participantClient()).storage.from(PLACE_IMAGES_BUCKET).remove(await filesOf(placeId));

    expect(await filesOf(placeId)).toHaveLength(1);
  });

  it('nobody writes the image columns directly', async () => {
    const { organizer, placeId } = await placeWithOrganizer();

    const { error } = await organizer.from('places').update({ image_author: 'Someone else' }).eq('id', placeId);

    expect(error?.code).toBe('42501');
  });
});
