import type { SupabaseClient } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { loginPath } from '@/lib/login';
import { signedInPerson, type SignedInPerson } from '@/lib/people';
import type { Place } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';

/**
 * Who is signed in on this request, for deciding what controls to show. If Auth cannot
 * answer, pages still render, as for a reader with no login; writes check again anyway.
 */
export async function currentPerson(): Promise<SignedInPerson | null> {
  try {
    return await signedInPerson(await sessionClient());
  } catch (error) {
    console.error('Could not tell who is signed in:', error);
    return null;
  }
}

/**
 * A client acting as the signed-in person, for a server action. Someone who is not signed in
 * (for example whose session ended while the form was open) is sent to log in and brought
 * back to `from`, rather than meeting an error.
 */
export async function signedInClient(from: string): Promise<SupabaseClient> {
  const client = await sessionClient();
  if (!(await signedInPerson(client))) redirect(loginPath(from));
  return client;
}

/**
 * Whether to show this person the controls that add a Place: anyone signed in. What a
 * Participant adds is a submission that waits for an Organizer (ADR-0009).
 */
export function canAddPlaces(person: SignedInPerson | null): boolean {
  return person !== null;
}

/**
 * Whether to show this person the controls that edit a Place they can see: anyone signed in.
 * The database decides what becomes of the change.
 * - An Organizer edits any Place, a pending one too, to fix a mistake before approving it.
 * - A Participant edits their own pending Place while it waits. A Participant can read a
 *   pending Place only if it is their own, so being able to see it is enough to know.
 * - A Participant's changes to an approved Place are a suggestion (see editsAsSuggestion).
 */
export function canEditPlace(person: SignedInPerson | null): boolean {
  return person !== null;
}

/**
 * Whether this person's changes to this Place wait for an Organizer as a pending edit, rather
 * than being written to the Place: a Participant's, to an approved Place (ADR-0009).
 */
export function editsAsSuggestion(person: SignedInPerson | null, place: Pick<Place, 'status'>): boolean {
  return person?.role === 'participant' && place.status === 'approved';
}

/** A refused change when what became of the Place could not be read. */
export const CHANGES_NOT_SAVED = 'Your changes were not saved.';

/**
 * Why a change to a Place was refused, from the Place as it is now: the page may have been
 * open while an Organizer approved or rejected it. `null`: the Place can no longer be read.
 */
export function refusedChangeText(now: object | null): string {
  if (!now) return 'Your changes were not saved: this Place is no longer here. An Organizer may have rejected it.';
  return 'Your changes were not saved: you cannot change this Place.';
}

/**
 * The `notice` a Place page is opened with when a change from its card was refused.
 * A fixed word in the URL, never the text itself, so a link cannot put words on the page.
 */
export const NOT_SAVED_NOTICE = 'not-saved';

/** The same, after a new Place was added but storing the image sent with it failed. */
export const IMAGE_NOT_SAVED_NOTICE = 'image-not-saved';

/** What a Place form says when saving failed for a reason the person cannot do anything about. */
export const SAVE_FAILED = 'Not saved: something went wrong on our side. Please try again.';

/**
 * Whether to show this person the control that removes a Place image: Organizers only. Anyone
 * who may edit a Place may add or replace its image; a Participant's waits for an Organizer.
 */
export function canRemovePlaceImage(person: SignedInPerson | null): boolean {
  return person?.role === 'organizer';
}

/**
 * Whether to show this person the controls that add and delete Past meetups at this Place:
 * Organizers only, and only at an approved Place (ADR-0010).
 */
export function canEditPastMeetups(person: SignedInPerson | null, place: Pick<Place, 'status'>): boolean {
  return person?.role === 'organizer' && place.status === 'approved';
}

/** What someone who may not add or delete a Past meetup is told. */
export const ONLY_ORGANIZERS_EDIT_PAST_MEETUPS = 'Not saved: only Organizers can add or delete Past meetups.';

/** What someone who may not remove a Place image is told. */
export const ONLY_ORGANIZERS_REMOVE_IMAGES = 'Only Organizers can remove a Place image.';
