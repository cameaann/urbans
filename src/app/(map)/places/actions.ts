'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { loginPath } from '@/lib/login';
import { signedInPerson } from '@/lib/people';
import { attributeChangeFromForm, attributesFromForm } from '@/components/place-card';
import {
  addPlace,
  approveSubmission,
  changesFrom,
  DuplicatePlace,
  getPlace,
  InvalidPlace,
  rejectSubmission,
  SubmissionGone,
  updatePlace,
  WriteRefused,
  type PlaceAttributes,
  type PlaceFormValues,
} from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { NOT_ALLOWED_TO_WRITE, NOT_SAVED_NOTICE } from '../current-person';

/**
 * What a Place form shows after a failed save: the error, and what was typed, so the form
 * can show it again. On success the action goes to the Place instead.
 */
export type PlaceFormResult = {
  error: string | null;
  typed?: { name: string; address: string; description: string | null; attributes?: PlaceAttributes };
  /** When the Place is already on the map: that Place, for a link to open it. */
  existing?: { id: string; name: string };
};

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
function formError(error: unknown, formData: FormData): PlaceFormResult {
  const typed = {
    name: text(formData, 'name'),
    address: text(formData, 'address'),
    description: formData.has('description') ? text(formData, 'description') : null,
    // The edit form's attributes, when it has them.
    attributes: attributesFromForm(formData) ?? undefined,
  };
  if (error instanceof InvalidPlace) return { error: error.message, typed };
  if (error instanceof DuplicatePlace) return { error: error.message, typed, existing: error.existing };
  if (error instanceof WriteRefused) return { error: NOT_ALLOWED_TO_WRITE, typed };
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
      address: text(formData, 'address'),
      latitude: coordinate(formData, 'latitude'),
      longitude: coordinate(formData, 'longitude'),
    }));
  } catch (error) {
    return formError(error, formData);
  }
  // The layout lists Places for the map; it is kept across navigations unless told it changed.
  revalidatePath('/', 'layout');
  redirect(`/places/${placeId}`);
}

/**
 * Saves the edit form. `openedWith` is what the form showed when it was opened, bound in
 * by the page, so only the fields this person changed are written.
 */
export async function editPlaceAction(
  placeId: string,
  openedWith: PlaceFormValues,
  _previous: PlaceFormResult,
  formData: FormData,
): Promise<PlaceFormResult> {
  const client = await signedInClient(`/places/${placeId}/edit`);
  const attributes = attributesFromForm(formData);
  if (!attributes) throw new Error('The edit form sent an attribute value it does not have.');
  const submitted = {
    name: text(formData, 'name'),
    address: text(formData, 'address'),
    description: text(formData, 'description'),
    latitude: coordinate(formData, 'latitude'),
    longitude: coordinate(formData, 'longitude'),
    attributes,
  };
  try {
    await updatePlace(client, placeId, changesFrom(openedWith, submitted));
  } catch (error) {
    const result = formError(error, formData);
    if (error instanceof WriteRefused) result.error = await whyEditRefused(client, placeId);
    return result;
  }
  // A new name or point changes the map in the layout too.
  revalidatePath('/', 'layout');
  redirect(`/places/${placeId}`);
}

/**
 * Why an edit was refused, read from the Place as it is now: the form may have been open while
 * an Organizer approved or rejected it.
 */
async function whyEditRefused(client: SupabaseClient, placeId: string): Promise<string> {
  const place = await getPlace(client, placeId);
  if (!place) return 'This Place was removed meanwhile, so your changes were not saved.';
  if (place.status === 'approved') return `Your changes were not saved. ${NOT_ALLOWED_TO_WRITE}`;
  return 'Your changes were not saved: you cannot change this Place.';
}

/**
 * The `notice` the submissions page is opened with after an approval or rejection that did not
 * go through. Fixed words in the URL, never the text itself, as NOT_SAVED_NOTICE.
 */
export type SubmissionNotice = 'already-on-map' | 'not-allowed';

/** Approves or rejects a submission from the submissions list, then shows the list again. */
async function handleSubmissionAction(handle: typeof approveSubmission, placeId: string): Promise<void> {
  const client = await signedInClient('/submissions');
  const query = new URLSearchParams();
  try {
    await handle(client, { kind: 'new-place', placeId });
  } catch (error) {
    if (error instanceof DuplicatePlace) {
      query.set('notice', 'already-on-map' satisfies SubmissionNotice);
      // Only the id: the page reads the Place itself, so a link cannot put words on it.
      query.set('existing', error.existing.id);
    } else if (error instanceof WriteRefused) {
      query.set('notice', 'not-allowed' satisfies SubmissionNotice);
    }
    // Another Organizer got there first: the list, shown again, no longer has it.
    else if (!(error instanceof SubmissionGone)) throw error;
  }
  // An approved Place joins the map in the layout.
  revalidatePath('/', 'layout');
  redirect(query.size ? `/submissions?${query}` : '/submissions');
}

export async function approveSubmissionAction(placeId: string): Promise<void> {
  await handleSubmissionAction(approveSubmission, placeId);
}

export async function rejectSubmissionAction(placeId: string): Promise<void> {
  await handleSubmissionAction(rejectSubmission, placeId);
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
    if (!(error instanceof WriteRefused)) throw error;
    // No longer allowed (for example no longer an Organizer): show the Place as it is now,
    // without the controls, with a line saying the change was not saved.
    revalidatePath(from);
    redirect(`${from}?notice=${NOT_SAVED_NOTICE}`);
  }
  revalidatePath(from);
}
