import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { PLACE_IMAGE_MAX_SIDE, PLACE_IMAGE_MAX_UPLOAD_BYTES, TOO_LARGE } from '@/lib/image-size';
import {
  addPlace,
  deletePlaceImageFile,
  newPlaceImagePath,
  NO_DATA_FOUND,
  PENDING_PLACE_IMAGES_BUCKET,
  PLACE_IMAGES_BUCKET,
  refusedOr,
  UUID_PATTERN,
  rejectSubmission,
  WriteRefused,
  type NewPlace,
  type WriteOutcome,
} from '@/lib/place-library';

/**
 * Adding, replacing and removing the Place image (issues #11 and #12, ADR-0008). An Organizer's
 * image shows at once; a Participant's waits for an Organizer (ADR-0009). Only an Organizer
 * removes one.
 * Server only: it reduces the image with sharp.
 */

/** What a Place image is stored as. */
const STORED_QUALITY = 82;

/** What a person sent cannot become the Place image; the message says why, in words to show them. */
export class InvalidPlaceImage extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidPlaceImage';
  }
}

export const NEEDS_IMAGE = 'Choose an image file.';
export const NEEDS_AUTHOR = "Give the name of the image's author.";
export const NEEDS_CONSENT = 'Confirm that you made this image, or that its author agreed to it being shown here.';
export const NOT_AN_IMAGE = 'This file is not an image we can read. Choose a JPEG, PNG or WebP.';

export type NewPlaceImage = {
  /** The file as sent; empty when none was chosen. */
  file: Blob;
  /** The author's name, as typed. */
  author: string;
  /** "I made this, or its author agreed to it being shown here." */
  consent: boolean;
};

/**
 * Sets or replaces the image of a Place, reduced to at most PLACE_IMAGE_MAX_SIDE on its longer
 * side and stored as a JPEG without the file's metadata (a phone photo's location included).
 * An Organizer's is applied at once, and a replaced image's file is deleted. A Participant's is
 * submitted: the Place keeps its image until an Organizer approves the new one, and an image
 * they already had waiting for this Place gives way to it.
 * Refused with InvalidPlaceImage without a file, the author's name or the confirmation, before
 * anything is stored; with WriteRefused for someone not signed in, or for no such Place.
 */
export async function setPlaceImage(
  client: SupabaseClient,
  placeId: string,
  image: NewPlaceImage,
): Promise<{ outcome: WriteOutcome }> {
  return storePlaceImage(client, placeId, await checkedImage(image));
}

/**
 * Adds a Place together with its image, as one submission when a Participant sends them
 * (ADR-0009). An image that will not do is refused before the Place is added, so a mistake in
 * either adds nothing. `imageSaved` is false if storing the image failed after that: the Place
 * is there, and its image can be added by editing it.
 */
export async function addPlaceWithImage(
  client: SupabaseClient,
  place: NewPlace,
  image: NewPlaceImage,
): Promise<{ placeId: string; outcome: WriteOutcome; imageSaved: boolean }> {
  const checked = await checkedImage(image);
  const added = await addPlace(client, place);
  try {
    await storePlaceImage(client, added.placeId, checked);
    return { ...added, imageSaved: true };
  } catch (error) {
    console.error('The Place was added, but saving its image failed:', error);
    return { ...added, imageSaved: false };
  }
}

/** An image ready to store: its file reduced, its author's name tidied, its confirmation given. */
type CheckedImage = { reduced: Buffer; author: string };

async function checkedImage(image: NewPlaceImage): Promise<CheckedImage> {
  const author = image.author.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (image.file.size === 0) throw new InvalidPlaceImage(NEEDS_IMAGE);
  if (author === '') throw new InvalidPlaceImage(NEEDS_AUTHOR);
  if (image.consent !== true) throw new InvalidPlaceImage(NEEDS_CONSENT);
  if (image.file.size > PLACE_IMAGE_MAX_UPLOAD_BYTES) throw new InvalidPlaceImage(TOO_LARGE);
  return { reduced: await reducedImage(new Uint8Array(await image.file.arrayBuffer())), author };
}

async function storePlaceImage(
  client: SupabaseClient,
  placeId: string,
  { reduced, author }: CheckedImage,
): Promise<{ outcome: WriteOutcome }> {
  // The path starts with the Place's id, which the database checks; a malformed id is no Place.
  if (!UUID_PATTERN.test(placeId)) throw new WriteRefused(ADD_IMAGE);

  const { data: auth } = await client.auth.getUser();
  if (!auth.user) throw new WriteRefused(ADD_IMAGE);
  // Asking only picks the way to go: the database lets no one but an Organizer set the image itself.
  const { data: isOrganizer, error: roleError } = await client.rpc('is_organizer');
  if (roleError) throw roleError;

  const bucket = isOrganizer ? PLACE_IMAGES_BUCKET : PENDING_PLACE_IMAGES_BUCKET;
  // A pending file is in its uploader's folder: that is how Storage knows whose it is.
  const path = isOrganizer ? newPlaceImagePath(placeId) : `${auth.user.id}/${newPlaceImagePath(placeId)}`;
  const { error: uploadError } = await client.storage.from(bucket).upload(path, reduced, { contentType: 'image/jpeg', upsert: false });
  if (uploadError) {
    if (isStorageRefusal(uploadError)) throw new WriteRefused(ADD_IMAGE, { cause: uploadError });
    throw uploadError;
  }

  const { data: previous, error } = await client.rpc(isOrganizer ? 'set_place_image' : 'suggest_place_image', {
    place_id: placeId,
    new_path: path,
    author,
    // checkedImage lets no image through without it.
    author_consent: true,
  });
  if (error) {
    // The image was not saved, so its file is of no use.
    await deletePlaceImageFile(client, path, bucket);
    throw imageRefusedOr(error, ADD_IMAGE);
  }
  if (previous) await deletePlaceImageFile(client, previous as string, bucket);
  if (isOrganizer) await dropImageOfPendingPlace(client, placeId);
  return { outcome: isOrganizer ? 'applied' : 'submitted' };
}

/**
 * Removes the image of a Place and deletes its file, for example when its author asks.
 * Organizers only (WriteRefused for anyone else, and for no such Place). A Place without
 * an image is left as it is.
 */
export async function removePlaceImage(client: SupabaseClient, placeId: string): Promise<void> {
  if (!UUID_PATTERN.test(placeId)) throw new WriteRefused(REMOVE_IMAGE);
  const { data: previous, error } = await client.rpc('remove_place_image', { place_id: placeId });
  if (error) throw imageRefusedOr(error, REMOVE_IMAGE);
  if (previous) await deletePlaceImageFile(client, previous as string);
  await dropImageOfPendingPlace(client, placeId);
}

/**
 * While a Place waits, the image its author sent is the one its form shows. An Organizer who
 * replaces or removes that image has decided on it, so it does not come back on approval.
 */
async function dropImageOfPendingPlace(client: SupabaseClient, placeId: string): Promise<void> {
  const { data, error } = await client
    .from('place_image_submissions')
    .select('id, places!inner (status)')
    .eq('place_id', placeId)
    .eq('places.status', 'pending');
  if (error) throw error;
  for (const { id } of data) await rejectSubmission(client, { kind: 'image', imageId: id });
}

/**
 * The image as it is stored: turned upright by its EXIF orientation, at most
 * PLACE_IMAGE_MAX_SIDE on its longer side (a smaller one is not enlarged), a JPEG with
 * no metadata. InvalidPlaceImage for a file that is not an image sharp reads.
 */
export async function reducedImage(bytes: Uint8Array): Promise<Buffer> {
  try {
    return await sharp(bytes)
      .rotate()
      .resize({ width: PLACE_IMAGE_MAX_SIDE, height: PLACE_IMAGE_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      // A transparent PNG gets a white background, as on the card, not a black one.
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: STORED_QUALITY })
      .toBuffer();
  } catch (cause) {
    throw Object.assign(new InvalidPlaceImage(NOT_AN_IMAGE), { cause });
  }
}

// What WriteRefused says was not allowed.
const ADD_IMAGE = 'add an image to this Place';
const REMOVE_IMAGE = 'remove the image of this Place';

// Postgres "check_violation": no author's name or no confirmation, which setPlaceImage checks first.
const CHECK_VIOLATION = '23514';

/** As the library's refusedOr, and also: no such Place is a refusal, a failed check a reason to show. */
function imageRefusedOr(error: PostgrestError, what: string): Error {
  if (error.code === NO_DATA_FOUND) return new WriteRefused(what, { cause: error });
  if (error.code === CHECK_VIOLATION) return new InvalidPlaceImage(error.message);
  return refusedOr(error, what);
}

/** Storage says no: a row-level security policy refused the file (it answers 403, or 400 with that message). */
function isStorageRefusal(error: Error & { statusCode?: string; status?: number }): boolean {
  return (
    error.statusCode === '403' ||
    error.status === 403 ||
    /row-level security|unauthorized/i.test(error.message)
  );
}
