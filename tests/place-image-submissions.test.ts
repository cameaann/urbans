import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { signedInPerson } from '@/lib/people';
import { InvalidPlaceImage, NEEDS_AUTHOR, NEEDS_CONSENT, removePlaceImage, setPlaceImage } from '@/lib/place-image';
import {
  addPlace,
  approveSubmission,
  getPlace,
  listSubmissions,
  PENDING_PLACE_IMAGES_BUCKET,
  pendingImageBy,
  pendingImageUrls,
  PLACE_IMAGES_BUCKET,
  rejectSubmission,
  SubmissionGone,
  WriteRefused,
  type ImageSubmission,
  type NewPlaceSubmission,
} from '@/lib/place-library';
import { anonymousClient, deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

const created: string[] = [];
const uploaders: string[] = [];

afterAll(async () => {
  const admin = serviceRoleClient();
  for (const placeId of created) {
    await removeAll(PLACE_IMAGES_BUCKET, await publicFilesOf(placeId));
    for (const uploader of uploaders) await removeAll(PENDING_PLACE_IMAGES_BUCKET, await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${uploader}/${placeId}`));
  }
  if (created.length) await admin.from('places').delete().in('id', created);
  await deleteTestUsers();
});

async function removeAll(bucket: string, paths: string[]) {
  if (paths.length) await serviceRoleClient().storage.from(bucket).remove(paths);
}

/** The stored files of a folder, as paths in the bucket; read with the service key. */
async function filesIn(bucket: string, folder: string): Promise<string[]> {
  const { data, error } = await serviceRoleClient().storage.from(bucket).list(folder);
  if (error) throw error;
  return data.map((file) => `${folder}/${file.name}`);
}

const publicFilesOf = (placeId: string) => filesIn(PLACE_IMAGES_BUCKET, placeId);

async function photo(): Promise<Blob> {
  const bytes = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#7a9ac4' } }).jpeg().toBuffer();
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

const newPlace = () => ({
  name: `Test: suggested image ${crypto.randomUUID()}`,
  latitude: 60.17,
  longitude: 24.94,
  address: 'Testikatu 1, 00100 Helsinki',
});

async function approvedPlace(): Promise<{ organizer: SupabaseClient; placeId: string }> {
  const organizer = await organizerClient();
  const { placeId } = await addPlace(organizer, newPlace());
  created.push(placeId);
  return { organizer, placeId };
}

async function participant(): Promise<{ client: SupabaseClient; id: string }> {
  const client = await participantClient();
  const { id } = (await signedInPerson(client))!;
  uploaders.push(id);
  return { client, id };
}

/** The one image this client sees waiting for the Place; fails if there is not exactly one. */
async function onlyImageFor(client: SupabaseClient, placeId: string): Promise<ImageSubmission> {
  const images = (await listSubmissions(client)).filter((s) => s.kind === 'image' && s.placeId === placeId);
  expect(images).toHaveLength(1);
  return images[0] as ImageSubmission;
}

/** An approved Place with an image by Anna, and a Participant's image by Mikko waiting to replace it. */
async function replacementWaiting() {
  const { organizer, placeId } = await approvedPlace();
  await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });
  const author = await participant();
  await setPlaceImage(author.client, placeId, { file: await photo(), author: 'Mikko', consent: true });
  return { organizer, placeId, author, image: await onlyImageFor(organizer, placeId) };
}

describe('a Participant suggests a Place image', () => {
  it('saves it as a submission, and the Place keeps its image for everyone', async () => {
    const { organizer, placeId } = await approvedPlace();
    await setPlaceImage(organizer, placeId, { file: await photo(), author: 'Anna', consent: true });
    const before = await publicFilesOf(placeId);
    const { client } = await participant();

    const { outcome } = await setPlaceImage(client, placeId, { file: await photo(), author: ' Mikko ', consent: true });

    expect(outcome).toBe('submitted');
    for (const reader of [anonymousClient(), client, organizer]) {
      expect((await getPlace(reader, placeId))?.image?.author).toBe('Anna');
    }
    expect(await publicFilesOf(placeId)).toEqual(before);
    expect(await onlyImageFor(client, placeId)).toMatchObject({ imageAuthor: 'Mikko', current: { author: 'Anna' } });
  });

  it('is seen, file included, by its author and by every Organizer', async () => {
    const { organizer, placeId, author, image } = await replacementWaiting();

    expect((await pendingImageBy(author.client, author.id, placeId))?.author).toBe('Mikko');
    for (const reader of [author.client, organizer, await organizerClient()]) {
      expect(await onlyImageFor(reader, placeId)).toEqual(image);
      const url = (await pendingImageUrls(reader, [image.imagePath])).get(image.imagePath);
      expect((await fetch(url!)).status).toBe(200);
    }
  });

  it('is seen by no one else, the file included', async () => {
    const { author, placeId, image } = await replacementWaiting();

    for (const reader of [anonymousClient(), await participantClient()]) {
      const { data } = await reader.from('place_image_submissions').select('id').eq('id', image.imageId);
      expect(data).toEqual([]);
      expect(await pendingImageBy(reader, author.id, placeId)).toBeNull();
      expect((await reader.storage.from(PENDING_PLACE_IMAGES_BUCKET).download(image.imagePath)).error).not.toBeNull();
      expect((await reader.storage.from(PENDING_PLACE_IMAGES_BUCKET).createSignedUrl(image.imagePath, 60)).error).not.toBeNull();
    }
    const publicUrl = anonymousClient().storage.from(PENDING_PLACE_IMAGES_BUCKET).getPublicUrl(image.imagePath).data.publicUrl;
    expect((await fetch(publicUrl)).ok).toBe(false);
  });

  it('is refused without the author or the confirmation, and nothing is stored', async () => {
    const { placeId } = await approvedPlace();
    const { client, id } = await participant();

    const noAuthor = setPlaceImage(client, placeId, { file: await photo(), author: ' ', consent: true });
    await expect(noAuthor).rejects.toThrow(InvalidPlaceImage);
    await expect(noAuthor).rejects.toThrow(NEEDS_AUTHOR);
    await expect(setPlaceImage(client, placeId, { file: await photo(), author: 'Mikko', consent: false })).rejects.toThrow(NEEDS_CONSENT);

    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${id}/${placeId}`)).toEqual([]);
    expect(await listSubmissions(client)).toEqual([]);
  });

  it('is refused by the database too without them, or without an uploaded file of their own', async () => {
    const { placeId, author, image } = await replacementWaiting();
    const suggest = async (client: SupabaseClient, path: string, name: string, consent: boolean) =>
      (await client.rpc('suggest_place_image', { place_id: placeId, new_path: path, author: name, author_consent: consent })).error?.code;

    expect(await suggest(author.client, image.imagePath, 'Mikko', false)).toBe('23514');
    expect(await suggest(author.client, image.imagePath, ' ', true)).toBe('23514');
    expect(await suggest(author.client, `${author.id}/${placeId}/made-up.jpg`, 'Mikko', true)).toBe('23514');
    // Someone else's file.
    expect(await suggest(await participantClient(), image.imagePath, 'Mikko', true)).toBe('23514');
    expect(await suggest(anonymousClient(), image.imagePath, 'Mikko', true)).toBe('42501');
  });

  it('gives way to their next image for the Place, under a new id, and its file is deleted', async () => {
    const { organizer, placeId, author, image: first } = await replacementWaiting();

    await setPlaceImage(author.client, placeId, { file: await photo(), author: 'Leena', consent: true });

    const second = await onlyImageFor(organizer, placeId);
    expect(second.imageAuthor).toBe('Leena');
    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${author.id}/${placeId}`)).toEqual([second.imagePath]);
    await expect(approveSubmission(organizer, first)).rejects.toThrow(SubmissionGone);
    expect((await getPlace(organizer, placeId))?.image?.author).toBe('Anna');
  });

  it('keeps the file as it was sent: its uploader cannot delete or change it while it waits', async () => {
    const { author, placeId, image } = await replacementWaiting();
    const bucket = author.client.storage.from(PENDING_PLACE_IMAGES_BUCKET);

    await bucket.remove([image.imagePath]);
    const { error } = await bucket.upload(image.imagePath, await photo(), { contentType: 'image/jpeg', upsert: true });

    expect(error).not.toBeNull();
    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${author.id}/${placeId}`)).toEqual([image.imagePath]);
  });

  it('is refused for a Place that is not there, or that they cannot see', async () => {
    const pending = await addPlace(await participantClient(), newPlace());
    created.push(pending.placeId);
    const { client, id } = await participant();

    for (const placeId of [crypto.randomUUID(), pending.placeId]) {
      await expect(setPlaceImage(client, placeId, { file: await photo(), author: 'Mikko', consent: true })).rejects.toThrow(WriteRefused);
      expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${id}/${placeId}`)).toEqual([]);
    }
  });

  it('is refused for a Place without an address, and nothing is stored', async () => {
    const { placeId } = await approvedPlace();
    await serviceRoleClient().from('places').update({ address: null }).eq('id', placeId);
    const { client, id } = await participant();

    const refused = setPlaceImage(client, placeId, { file: await photo(), author: 'Mikko', consent: true });
    await expect(refused).rejects.toThrow('once this Place has an address');

    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${id}/${placeId}`)).toEqual([]);
  });

  it('is refused for a reader with no login', async () => {
    const { placeId } = await approvedPlace();

    await expect(
      setPlaceImage(anonymousClient(), placeId, { file: await photo(), author: 'Mikko', consent: true }),
    ).rejects.toThrow(WriteRefused);
  });
});

describe('an Organizer decides on a suggested image', () => {
  it('approving shows it to everyone with its author, and deletes the old file and the waiting one', async () => {
    const { organizer, placeId, author, image } = await replacementWaiting();
    const [old] = await publicFilesOf(placeId);

    await approveSubmission(organizer, image);

    const place = await getPlace(anonymousClient(), placeId);
    expect(place?.image?.author).toBe('Mikko');
    const response = await fetch(place!.image!.url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    const files = await publicFilesOf(placeId);
    expect(files).toHaveLength(1);
    expect(files).not.toContain(old);
    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${author.id}/${placeId}`)).toEqual([]);
    expect(await listSubmissions(author.client)).toEqual([]);
  });

  it('rejecting deletes its file, and the Place keeps the image it has', async () => {
    const { organizer, placeId, author, image } = await replacementWaiting();
    const before = await publicFilesOf(placeId);

    await rejectSubmission(organizer, image);

    expect((await getPlace(anonymousClient(), placeId))?.image?.author).toBe('Anna');
    expect(await publicFilesOf(placeId)).toEqual(before);
    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${author.id}/${placeId}`)).toEqual([]);
    expect(await listSubmissions(author.client)).toEqual([]);
  });

  it('says so when another Organizer was first, and leaves no copy of the file behind', async () => {
    const { organizer, placeId, image } = await replacementWaiting();
    await rejectSubmission(await organizerClient(), image);
    const before = await publicFilesOf(placeId);

    await expect(approveSubmission(organizer, image)).rejects.toThrow(SubmissionGone);
    await expect(rejectSubmission(organizer, image)).rejects.toThrow(SubmissionGone);

    expect(await publicFilesOf(placeId)).toEqual(before);
  });

  it('is for Organizers alone: not its author, another Participant or a reader with no login', async () => {
    const { placeId, author, image } = await replacementWaiting();
    const before = await publicFilesOf(placeId);

    for (const person of [author.client, await participantClient(), anonymousClient()]) {
      await expect(approveSubmission(person, image)).rejects.toThrow(WriteRefused);
      await expect(rejectSubmission(person, image)).rejects.toThrow(WriteRefused);
      const { error } = await person.rpc('approve_place_image', { submission_id: image.imageId, public_path: `${placeId}/x.jpg` });
      expect(error?.code).toBe('42501');
    }

    expect(await onlyImageFor(author.client, placeId)).toEqual(image);
    expect(await publicFilesOf(placeId)).toEqual(before);
  });
});

describe('a Participant adds an image to their own Place that still waits', () => {
  async function pendingPlaceWithImage() {
    const author = await participant();
    const { placeId } = await addPlace(author.client, newPlace());
    created.push(placeId);
    const { outcome } = await setPlaceImage(author.client, placeId, { file: await photo(), author: 'Mikko', consent: true });
    return { author, placeId, outcome };
  }

  /** The Place as this Organizer sees it in the list, image included. */
  async function submissionOf(organizer: SupabaseClient, placeId: string): Promise<NewPlaceSubmission> {
    const found = (await listSubmissions(organizer)).filter((s) => s.placeId === placeId);
    expect(found.map((s) => s.kind)).toEqual(['new-place']);
    return found[0] as NewPlaceSubmission;
  }

  it('waits as one submission with the Place', async () => {
    const { author, placeId, outcome } = await pendingPlaceWithImage();

    expect(outcome).toBe('submitted');
    for (const reader of [author.client, await organizerClient()]) {
      expect((await submissionOf(reader, placeId)).image).toMatchObject({ imageAuthor: 'Mikko', current: null });
    }
  });

  it('is published with the Place by one approval, and its waiting file is deleted', async () => {
    const { author, placeId } = await pendingPlaceWithImage();
    const organizer = await organizerClient();
    const { image } = await submissionOf(organizer, placeId);

    await approveSubmission(organizer, { kind: 'new-place', placeId, imageId: image!.imageId });

    expect(await getPlace(anonymousClient(), placeId)).toMatchObject({ status: 'approved', image: { author: 'Mikko' } });
    expect(await publicFilesOf(placeId)).toHaveLength(1);
    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${author.id}/${placeId}`)).toEqual([]);
    expect(await listSubmissions(author.client)).toEqual([]);
  });

  it('is not approved unseen: without naming it, or after its author changed it, the Place still waits', async () => {
    const { author, placeId } = await pendingPlaceWithImage();
    const organizer = await organizerClient();
    const { image } = await submissionOf(organizer, placeId);
    await setPlaceImage(author.client, placeId, { file: await photo(), author: 'Leena', consent: true });

    for (const imageId of [undefined, image!.imageId, crypto.randomUUID(), 'not-an-id']) {
      await expect(approveSubmission(organizer, { kind: 'new-place', placeId, imageId })).rejects.toThrow(SubmissionGone);
    }

    expect((await submissionOf(organizer, placeId)).image?.imageAuthor).toBe('Leena');
    expect(await publicFilesOf(placeId)).toEqual([]);
  });

  it('is approved with the Place by Organizers alone', async () => {
    const { author, placeId } = await pendingPlaceWithImage();
    const { image } = await submissionOf(author.client, placeId);

    for (const person of [author.client, await participantClient(), anonymousClient()]) {
      const approval = approveSubmission(person, { kind: 'new-place', placeId, imageId: image!.imageId });
      await expect(approval).rejects.toThrow(WriteRefused);
    }

    expect((await getPlace(author.client, placeId))?.status).toBe('pending');
    expect(await publicFilesOf(placeId)).toEqual([]);
  });

  it('gives way to an Organizer’s decision on it while the Place waits', async () => {
    const replaced = await pendingPlaceWithImage();
    const removed = await pendingPlaceWithImage();
    const organizer = await organizerClient();

    await setPlaceImage(organizer, replaced.placeId, { file: await photo(), author: 'Anna', consent: true });
    await removePlaceImage(organizer, removed.placeId);

    for (const { author, placeId } of [replaced, removed]) {
      expect((await submissionOf(organizer, placeId)).image).toBeNull();
      expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${author.id}/${placeId}`)).toEqual([]);
      await approveSubmission(organizer, { kind: 'new-place', placeId });
    }
    expect((await getPlace(organizer, replaced.placeId))?.image?.author).toBe('Anna');
    expect((await getPlace(organizer, removed.placeId))?.image).toBeNull();
  });

  it('is deleted with its file when the Place is rejected', async () => {
    const { author, placeId } = await pendingPlaceWithImage();

    await rejectSubmission(await organizerClient(), { kind: 'new-place', placeId });

    expect(await listSubmissions(author.client)).toEqual([]);
    expect(await filesIn(PENDING_PLACE_IMAGES_BUCKET, `${author.id}/${placeId}`)).toEqual([]);
  });
});
