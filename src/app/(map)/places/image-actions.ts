'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { InvalidPlaceImage, removePlaceImage, setPlaceImage } from '@/lib/place-image';
import { WriteRefused } from '@/lib/place-library';
import { ONLY_ORGANIZERS_CHANGE_IMAGES, SAVE_FAILED, signedInClient } from '../current-person';

/**
 * What the image form shows after a failed save: the error, and the author's name as typed.
 * The file cannot be given back to a file field, so it is chosen again.
 */
export type PlaceImageFormResult = {
  error: string | null;
  typedAuthor?: string;
};

/** Saves the image form: adds the Place image or replaces it, then shows the Place. */
export async function setPlaceImageAction(
  placeId: string,
  _previous: PlaceImageFormResult,
  formData: FormData,
): Promise<PlaceImageFormResult> {
  const client = await signedInClient(`/places/${placeId}/image`);
  const file = formData.get('image');
  const author = String(formData.get('author') ?? '');
  try {
    await setPlaceImage(client, placeId, {
      file: file instanceof Blob ? file : new Blob([]),
      author,
      // A checkbox sends its value only when it is ticked.
      consent: formData.get('consent') === 'yes',
    });
  } catch (error) {
    return { error: imageErrorText(error), typedAuthor: author };
  }
  // As every write to a Place: the layout is kept across navigations unless told it changed.
  revalidatePath('/', 'layout');
  redirect(`/places/${placeId}`);
}

/** Removes the Place image and deletes its file, then shows the Place. */
export async function removePlaceImageAction(placeId: string, _previous: PlaceImageFormResult): Promise<PlaceImageFormResult> {
  const client = await signedInClient(`/places/${placeId}/image`);
  try {
    await removePlaceImage(client, placeId);
  } catch (error) {
    return { error: imageErrorText(error) };
  }
  revalidatePath('/', 'layout');
  redirect(`/places/${placeId}`);
}

function imageErrorText(error: unknown): string {
  if (error instanceof InvalidPlaceImage) return error.message;
  if (error instanceof WriteRefused) return ONLY_ORGANIZERS_CHANGE_IMAGES;
  console.error('Saving a Place image failed:', error);
  return SAVE_FAILED;
}
