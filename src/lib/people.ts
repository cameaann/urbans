import type { SupabaseClient } from '@supabase/supabase-js';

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
  const { data } = await client.auth.getUser();
  if (!data.user) return null;
  const { data: isOrganizer, error } = await client.rpc('is_organizer');
  if (error) throw error;
  return { id: data.user.id, email: data.user.email ?? '', role: isOrganizer ? 'organizer' : 'participant' };
}
