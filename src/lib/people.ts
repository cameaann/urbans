import { isAuthApiError, isAuthSessionMissingError, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Who is signed in. Registration is open (ADR-0009), so anyone signed in is a
 * Participant; some Participants are also Organizers, marked by hand in the database.
 */

export type Role = 'participant' | 'organizer';

export type SignedInPerson = {
  id: string;
  email: string;
  role: Role;
};

/** The person signed in on this client, or null for a reader with no login. */
export async function signedInPerson(client: SupabaseClient): Promise<SignedInPerson | null> {
  // getUser asks the Auth server, so a forged or revoked session is not trusted.
  const { data, error: authError } = await client.auth.getUser();
  if (authError) {
    // No session, or one the Auth server refuses (ended, expired, forged): no one is signed in.
    if (isAuthSessionMissingError(authError)) return null;
    if (isAuthApiError(authError) && (authError.status === 401 || authError.status === 403)) return null;
    // Anything else, such as the Auth server being unreachable or turning requests away
    // (429), is a failure, not a logout.
    throw authError;
  }
  const { data: isOrganizer, error } = await client.rpc('is_organizer');
  if (error) throw error;
  return { id: data.user.id, email: data.user.email ?? '', role: isOrganizer ? 'organizer' : 'participant' };
}
