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
 * Whether to show this person the controls that add a Place: anyone signed in. What a
 * Participant adds is a submission that waits for an Organizer (ADR-0009).
 */
export function canAddPlaces(person: SignedInPerson | null): boolean {
  return person !== null;
}

/**
 * Whether to show this person the controls that edit this Place. Row-level security decides
 * what is really allowed; this only keeps controls that would fail off the page.
 * - An Organizer edits approved Places; a pending one they approve or reject instead.
 * - A Participant edits their own pending Place while it waits. A Participant can read a
 *   pending Place only if it is their own, so being able to see it is enough to know.
 *   Edits to approved Places arrive with pending edits (#10).
 */
export function canEditPlace(person: SignedInPerson | null, place: Pick<Place, 'status'>): boolean {
  if (!person) return false;
  return person.role === 'organizer' ? place.status === 'approved' : place.status === 'pending';
}

/** What a signed-in person who may not change a Place is told. */
export const NOT_ALLOWED_TO_WRITE = 'Only Organizers can change approved Places for now.';

/**
 * The `notice` a Place page is opened with when a change from its card was refused.
 * A fixed word in the URL, never the text itself, so a link cannot put words on the page.
 */
export const NOT_SAVED_NOTICE = 'not-saved';
