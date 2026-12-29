'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { PastMeetupFormResult } from '@/components/past-meetups';
import { attributeChangeFromForm, attributesFromForm } from '@/components/place-card';
import { addPastMeetup, deletePastMeetup, InvalidPastMeetup } from '@/lib/past-meetups';
import { addPlaceWithImage, InvalidPlaceImage, removePlaceImage, setPlaceImage, type NewPlaceImage } from '@/lib/place-image';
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
  type CalendarDate,
  type Place,
  type PlaceAttributes,
  type PlaceFormValues,
  type SubmissionRef,
} from '@/lib/place-library';
import {
  CHANGES_NOT_SAVED,
  IMAGE_NOT_SAVED_NOTICE,
  NOT_SAVED_NOTICE,
  ONLY_ORGANIZERS_EDIT_PAST_MEETUPS,
  ONLY_ORGANIZERS_REMOVE_IMAGES,
  refusedChangeText,
  SAVE_FAILED,
  signedInClient,
} from '../current-person';
import { typedFromForm } from './typed-form';

/**
 * What a Place form shows after a failed save: the error, and what was typed, so the form
 * can show it again. On success the action goes to the Place instead.
 */
export type PlaceFormResult = {
  error: string | null;
  typed?: {
    name: string;
    address: string;
    description: string | null;
    attributes?: PlaceAttributes;
    /** The author of a new Place image, as typed; the file cannot be given back to a file field. */
    imageAuthor?: string;
  };
  /** When the Place is already on the map: that Place, for a link to open it. */
  existing?: { id: string; name: string };
};

/**
 * Turns a failed save into words for the form, keeping what was typed. A failure that is not
 * a refusal (the database out of reach for a moment, say) is logged and still keeps the form,
 * so the person can try again without typing it all anew.
 */
function formError(error: unknown, formData: FormData): PlaceFormResult {
  const typed = typedFromForm(formData);
  if (error instanceof InvalidPlace || error instanceof InvalidPlaceImage) return { error: error.message, typed };
  if (error instanceof DuplicatePlace) return { error: error.message, typed, existing: error.existing };
  if (error instanceof WriteRefused) return { error: CHANGES_NOT_SAVED, typed };
  console.error('Saving a Place failed:', error);
  return { error: SAVE_FAILED, typed };
}

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? '');
}

/** A coordinate from the form; an empty or broken one becomes NaN, which the library refuses. */
function coordinate(formData: FormData, name: string): number {
  const value = text(formData, name).trim();
  return value === '' ? NaN : Number(value);
}

/** Adds a Place, with the image chosen in the form if there is one: then both wait for approval as one submission. */
export async function addPlaceAction(_previous: PlaceFormResult, formData: FormData): Promise<PlaceFormResult> {
  const client = await signedInClient('/places/new');
  const place = {
    name: text(formData, 'name'),
    address: text(formData, 'address'),
    latitude: coordinate(formData, 'latitude'),
    longitude: coordinate(formData, 'longitude'),
  };
  const image = newImageFromForm(formData);
  let placeId: string;
  let imageSaved = true;
  try {
    if (image) ({ placeId, imageSaved } = await addPlaceWithImage(client, place, image));
    else ({ placeId } = await addPlace(client, place));
  } catch (error) {
    return formError(error, formData);
  }
  // The layout lists Places for the map; it is kept across navigations unless told it changed.
  revalidatePath('/', 'layout');
  redirect(`/places/${placeId}${imageSaved ? '' : `?notice=${IMAGE_NOT_SAVED_NOTICE}`}`);
}

/**
 * Saves the edit form. `openedWith` is what the form showed when it was opened, bound in
 * by the page, so only the fields this person changed are written. The form may also send the
 * Place image: a new one with its author and confirmation (a Participant's waits for approval),
 * or, from an Organizer, the word to remove it.
 * The image goes first, since it can fail for reasons of its own (a file that is not an image,
 * say): then nothing is saved and the form says why.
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
  const imageChange = imageChangeFromForm(formData);
  if (imageChange) {
    try {
      if (imageChange === 'remove') await removePlaceImage(client, placeId);
      else await setPlaceImage(client, placeId, imageChange);
    } catch (error) {
      const typed = typedFromForm(formData);
      if (!(error instanceof WriteRefused)) return { error: imageErrorText(error), typed };
      const refused = imageChange === 'remove' ? ONLY_ORGANIZERS_REMOVE_IMAGES : await whyEditRefused(client, placeId);
      return { error: refused, typed };
    }
    // Saved now: if the rest is refused below, the form shows the new image as the one there.
    revalidatePath('/', 'layout');
  }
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
 * The image change the edit form sends, if any: a chosen file with its author and confirmation,
 * or "remove" for the image there now.
 */
function imageChangeFromForm(formData: FormData): NewPlaceImage | 'remove' | null {
  return newImageFromForm(formData) ?? (formData.get('image-remove') === 'yes' ? 'remove' : null);
}

/** The image chosen in a Place form, with its author and confirmation, or null if none was. */
function newImageFromForm(formData: FormData): NewPlaceImage | null {
  const file = formData.get('image');
  if (!(file instanceof Blob) || file.size === 0) return null;
  return {
    file,
    author: text(formData, 'image-author'),
    // A checkbox sends its value only when it is ticked.
    consent: formData.get('image-consent') === 'yes',
  };
}

function imageErrorText(error: unknown): string {
  if (error instanceof InvalidPlaceImage) return error.message;
  console.error('Saving a Place image failed:', error);
  return SAVE_FAILED;
}

/**
 * The Place as it is now, read after a refused change to say why: null if it can no longer be
 * read, undefined if even reading it failed. Only an explanation hangs on it, so a failure here
 * must not take the person's form or page away.
 */
async function placeAfterRefusal(client: SupabaseClient, placeId: string): Promise<Place | null | undefined> {
  try {
    return await getPlace(client, placeId);
  } catch (error) {
    console.error('Could not read the Place to explain a refused change:', error);
    return undefined;
  }
}

/** Why an edit was refused: the form may have been open while an Organizer approved or rejected the Place. */
async function whyEditRefused(client: SupabaseClient, placeId: string): Promise<string> {
  const now = await placeAfterRefusal(client, placeId);
  return now === undefined ? CHANGES_NOT_SAVED : refusedChangeText(now);
}

/**
 * The `notice` the submissions page is opened with after an approval, a rejection or a change
 * that did not go through. Fixed words in the URL, never the text itself, as NOT_SAVED_NOTICE.
 * `gone`: a change to a Place that is no longer there, for example one an Organizer rejected.
 * `edit-changed`: a pending edit or image that was handled, or changed by its author, since the list was shown.
 */
export type SubmissionNotice = 'already-on-map' | 'not-allowed' | 'gone' | 'edit-changed';

/** Approves or rejects a submission from the submissions list, then shows the list again. */
async function handleSubmissionAction(handle: typeof approveSubmission, submission: SubmissionRef): Promise<void> {
  const client = await signedInClient('/submissions');
  const query = new URLSearchParams();
  try {
    await handle(client, submission);
  } catch (error) {
    if (error instanceof DuplicatePlace) {
      query.set('notice', 'already-on-map' satisfies SubmissionNotice);
      // Only the id: the page reads the Place itself, so a link cannot put words on it.
      query.set('existing', error.existing.id);
    } else if (error instanceof WriteRefused) {
      query.set('notice', 'not-allowed' satisfies SubmissionNotice);
    }
    // Another Organizer got there first: the list, shown again, no longer has it. An edit or
    // an image may still be there, changed by its author, so the list says to look again.
    else if (!(error instanceof SubmissionGone)) throw error;
    // So may a new Place, when its author has changed the image sent with it.
    else if (submission.kind !== 'new-place' || (await stillWaits(client, submission.placeId))) {
      query.set('notice', 'edit-changed' satisfies SubmissionNotice);
    }
  }
  // An approved Place joins the map in the layout; an approved edit may rename or move one.
  revalidatePath('/', 'layout');
  redirect(query.size ? `/submissions?${query}` : '/submissions');
}

async function stillWaits(client: SupabaseClient, placeId: string): Promise<boolean> {
  return (await placeAfterRefusal(client, placeId))?.status === 'pending';
}

export async function approveSubmissionAction(submission: SubmissionRef): Promise<void> {
  await handleSubmissionAction(approveSubmission, submission);
}

export async function rejectSubmissionAction(submission: SubmissionRef): Promise<void> {
  await handleSubmissionAction(rejectSubmission, submission);
}

/**
 * Sets one attribute of a Place from its card, leaving the others as they are. A Participant's
 * change to an approved Place becomes a suggestion, which the card then shows on that tile.
 */
export async function setPlaceAttributeAction(placeId: string, formData: FormData): Promise<void> {
  const from = `/places/${placeId}`;
  const client = await signedInClient(from);
  const change = attributeChangeFromForm(formData);
  if (!change) throw new Error('The Place card sent an attribute or value it does not have.');
  try {
    await updatePlace(client, placeId, change);
  } catch (error) {
    if (!(error instanceof WriteRefused)) throw error;
    // The Place is gone (an Organizer rejected it while the card was open): its page would only
    // say "Place not found", so go to the submissions, with a line saying what happened.
    if ((await placeAfterRefusal(client, placeId)) === null) {
      revalidatePath('/', 'layout');
      redirect(`/submissions?notice=${'gone' satisfies SubmissionNotice}`);
    }
    // Not allowed: show the Place as it is now, with a line saying the change was not saved.
    revalidatePath(from);
    redirect(`${from}?notice=${NOT_SAVED_NOTICE}`);
  }
  // The layout too: a suggestion joins the count of submissions there.
  revalidatePath('/', 'layout');
}

/** Adds a Past meetup at a Place from its card; what was typed comes back with an error. */
export async function addPastMeetupAction(
  placeId: string,
  _previous: PastMeetupFormResult,
  formData: FormData,
): Promise<PastMeetupFormResult> {
  const client = await signedInClient(`/places/${placeId}`);
  const typed = { date: text(formData, 'date'), instagramUrl: text(formData, 'instagram-url') };
  try {
    await addPastMeetup(client, placeId, typed);
  } catch (error) {
    return { error: pastMeetupErrorText(error), typed };
  }
  // The layout too: pages kept across navigations, such as "not visited for a while", show it.
  revalidatePath('/', 'layout');
  return { error: null };
}

/** Deletes the Past meetup at a Place on a date, from its card. Gives back why it was not deleted, or null. */
export async function deletePastMeetupAction(placeId: string, date: CalendarDate): Promise<string | null> {
  const client = await signedInClient(`/places/${placeId}`);
  try {
    await deletePastMeetup(client, placeId, date);
  } catch (error) {
    return pastMeetupErrorText(error);
  }
  revalidatePath('/', 'layout');
  return null;
}

function pastMeetupErrorText(error: unknown): string {
  if (error instanceof InvalidPastMeetup) return error.message;
  if (error instanceof WriteRefused) return ONLY_ORGANIZERS_EDIT_PAST_MEETUPS;
  console.error('Saving a Past meetup failed:', error);
  return SAVE_FAILED;
}
