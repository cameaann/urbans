import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The Place library: all reading and writing of Places goes through here.
 * It takes a Supabase client as a parameter, so the same code runs for an
 * anonymous reader or a signed-in Participant; row-level security decides
 * what each of them gets back.
 */

export type MapPlace = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
};

export async function listPlacesForMap(client: SupabaseClient): Promise<MapPlace[]> {
  const { data, error } = await client
    .from('places')
    .select('id, name, latitude, longitude')
    .order('name');
  if (error) throw error;
  return data;
}

export type Place = {
  id: string;
  name: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One Place for its page, or null if there is none this client may read. */
export async function getPlace(client: SupabaseClient, id: string): Promise<Place | null> {
  // A malformed id in a URL is "no such Place", not a database error.
  if (!UUID_PATTERN.test(id)) return null;
  const { data, error } = await client.from('places').select('id, name').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
