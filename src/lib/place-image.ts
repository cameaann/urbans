import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { PLACE_IMAGE_MAX_SIDE } from '@/lib/image-size';
import { PLACE_IMAGES_BUCKET, WriteRefused } from '@/lib/place-library';

/**
 * Adding, replacing and removing the Place image (issue #11, ADR-0008). For now only an
 * Organizer does this, and it shows at once; the database refuses anyone else.
 * Server only: it reduces the image with sharp.
 */

/**
 * The largest file the server takes. The browser reduces an image before sending it, so this
 * is only reached by a file it could not reduce; it stays under Vercel's 4.5 MB request limit.
 */
export const PLACE_IMAGE_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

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
export const TOO_LARGE = 'This file is too large. Choose an image under 4 MB.';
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
 * Refused with InvalidPlaceImage without a file, the author's name or the confirmation, before
 * anything is stored; with WriteRefused for anyone but an Organizer, or for no such Place.
 * A replaced image's file is deleted.
 */
export async function setPlaceImage(client: SupabaseClient, placeId: string, image: NewPlaceImage): Promise<void> {
  const author = image.author.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (image.file.size === 0) throw new InvalidPlaceImage(NEEDS_IMAGE);
  if (author === '') throw new InvalidPlaceImage(NEEDS_AUTHOR);
  if (image.consent !== true) throw new InvalidPlaceImage(NEEDS_CONSENT);
  if (image.file.size > PLACE_IMAGE_MAX_UPLOAD_BYTES) throw new InvalidPlaceImage(TOO_LARGE);
  // The path starts with the Place's id, which the database checks; a malformed id is no Place.
  if (!UUID_PATTERN.test(placeId)) throw new WriteRefused('add an image to this Place');

  const reduced = await reducedImage(new Uint8Array(await image.file.arrayBuffer()));
  // A new file each time, never written over: a cached copy of the old image can't show under the new one.
  const path = `${placeId.toLowerCase()}/${crypto.randomUUID()}.jpg`;
  const storage = client.storage.from(PLACE_IMAGES_BUCKET);
  const { error: uploadError } = await storage.upload(path, reduced, { contentType: 'image/jpeg', upsert: false });
  if (uploadError) {
    if (isStorageRefusal(uploadError)) throw new WriteRefused('add an image to this Place', { cause: uploadError });
    throw uploadError;
  }

  const { data: previous, error } = await client.rpc('set_place_image', {
    place_id: placeId,
    new_path: path,
    author,
    author_consent: image.consent,
  });
  if (error) {
    // The image was not set, so its file is of no use.
    await deleteFile(client, path);
    throw refusedOr(error, 'add an image to this Place');
  }
  if (previous) await deleteFile(client, previous as string);
}

/**
 * Removes the image of a Place and deletes its file, for example when its author asks.
 * Organizers only (WriteRefused for anyone else, and for no such Place). A Place without
 * an image is left as it is.
 */
export async function removePlaceImage(client: SupabaseClient, placeId: string): Promise<void> {
  if (!UUID_PATTERN.test(placeId)) throw new WriteRefused('remove the image of this Place');
  const { data: previous, error } = await client.rpc('remove_place_image', { place_id: placeId });
  if (error) throw refusedOr(error, 'remove the image of this Place');
  if (previous) await deleteFile(client, previous as string);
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

/**
 * Deletes a file whose image is no longer shown. The change itself is already saved, so a
 * failure here is logged rather than shown: the person did what they meant to, and the file
 * only takes space.
 */
async function deleteFile(client: SupabaseClient, path: string): Promise<void> {
  const { error } = await client.storage.from(PLACE_IMAGES_BUCKET).remove([path]);
  if (error) console.error(`Could not delete the Place image file ${path}:`, error);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Postgres "insufficient_privilege": not an Organizer. "no_data_found": no such Place.
// "check_violation": no author's name or no confirmation, which setPlaceImage checks first.
const INSUFFICIENT_PRIVILEGE = '42501';
const NO_DATA_FOUND = 'P0002';
const CHECK_VIOLATION = '23514';

function refusedOr(error: PostgrestError, what: string): Error {
  if (error.code === INSUFFICIENT_PRIVILEGE || error.code === NO_DATA_FOUND) return new WriteRefused(what, { cause: error });
  if (error.code === CHECK_VIOLATION) return new InvalidPlaceImage(error.message);
  return error;
}

/** Storage says no: a row-level security policy refused the file (it answers 403, or 400 with that message). */
function isStorageRefusal(error: Error & { statusCode?: string; status?: number }): boolean {
  return (
    error.statusCode === '403' ||
    error.status === 403 ||
    /row-level security|unauthorized/i.test(error.message)
  );
}
