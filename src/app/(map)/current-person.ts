import { signedInPerson, type SignedInPerson } from '@/lib/people';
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
 * Whether to show this person the controls that add and edit Places. Only Organizers
 * write Places until Participants' submissions arrive (#9); row-level security decides
 * what is really allowed, this only keeps controls that would fail off the page.
 */
export function canWritePlaces(person: SignedInPerson | null): boolean {
  return person?.role === 'organizer';
}

/** What a signed-in person who may not write Places is told. */
export const NOT_ALLOWED_TO_WRITE = 'Only Organizers can add and edit Places for now.';

/**
 * The `notice` a Place page is opened with when a change from its card was refused.
 * A fixed word in the URL, never the text itself, so a link cannot put words on the page.
 */
export const NOT_SAVED_NOTICE = 'not-saved';
