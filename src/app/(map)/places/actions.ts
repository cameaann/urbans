'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { loginPath } from '@/lib/login';
import { signedInPerson } from '@/lib/people';
import { attributeChangeFromForm } from '@/components/place-card';
import { addPlace, InvalidPlace, updatePlace, WriteRefused } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { NOT_ALLOWED_TO_WRITE } from '../current-person';

/** What a Place form shows after a failed save; on success the action goes to the Place instead. */
export type PlaceFormResult = { error: string | null };

/**
 * A client acting as the signed-in person. Someone who is not signed in (for example
 * whose session ended while the form was open) is sent to log in and brought back to `from`,
 * rather than meeting an error.
 */
async function signedInClient(from: string): Promise<SupabaseClient> {
  const client = await sessionClient();
  if (!(await signedInPerson(client))) redirect(loginPath(from));
  return client;
}

/** Turns what the library refuses into words for the form; anything else is a real failure. */
function formError(error: unknown): PlaceFormResult {
  if (error instanceof InvalidPlace) return { error: error.message };
  if (error instanceof WriteRefused) return { error: NOT_ALLOWED_TO_WRITE };
  throw error;
}

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? '');
}

/** A coordinate from the form; an empty or broken one becomes NaN, which the library refuses. */
function coordinate(formData: FormData, name: string): number {
  const value = text(formData, name).trim();
  return value === '' ? NaN : Number(value);
}

export async function addPlaceAction(_previous: PlaceFormResult, formData: FormData): Promise<PlaceFormResult> {
  const client = await signedInClient('/places/new');
  let placeId: string;
  try {
    ({ placeId } = await addPlace(client, {
      name: text(formData, 'name'),
      latitude: coordinate(formData, 'latitude'),
      longitude: coordinate(formData, 'longitude'),
    }));
  } catch (error) {
    return formError(error);
  }
  // The layout lists Places for the map; it is kept across navigations unless told it changed.
  revalidatePath('/', 'layout');
  redirect(`/places/${placeId}`);
}

export async function editPlaceAction(placeId: string, _previous: PlaceFormResult, formData: FormData): Promise<PlaceFormResult> {
  const client = await signedInClient(`/places/${placeId}/edit`);
  try {
    await updatePlace(client, placeId, {
      name: text(formData, 'name'),
      description: text(formData, 'description'),
      latitude: coordinate(formData, 'latitude'),
      longitude: coordinate(formData, 'longitude'),
    });
  } catch (error) {
    return formError(error);
  }
  // A new name or point changes the map in the layout too.
  revalidatePath('/', 'layout');
  redirect(`/places/${placeId}`);
}

/** Sets one attribute of a Place from its card, leaving the others as they are. */
export async function setPlaceAttributeAction(placeId: string, formData: FormData): Promise<void> {
  const from = `/places/${placeId}`;
  const client = await signedInClient(from);
  const change = attributeChangeFromForm(formData);
  if (!change) throw new Error('The Place card sent an attribute or value it does not have.');
  try {
    await updatePlace(client, placeId, change);
  } catch (error) {
    // No longer allowed (for example no longer an Organizer): show the Place as it is
    // now, without the controls, rather than an error page.
    if (!(error instanceof WriteRefused)) throw error;
  }
  revalidatePath(from);
}
