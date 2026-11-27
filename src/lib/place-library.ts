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

export type IndoorOutdoor = 'indoor' | 'outdoor' | null;

/** The five Place attributes; null in any of them means "not known yet" (ADR-0004). */
export type PlaceAttributes = {
  indoorOutdoor: IndoorOutdoor;
  rainShelter: boolean | null;
  seating: boolean | null;
  toiletOrCafe: boolean | null;
  transportStop: boolean | null;
};

export type Place = {
  id: string;
  name: string;
  description: string | null;
  attributes: PlaceAttributes;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One Place for its page, or null if there is none this client may read. */
export async function getPlace(client: SupabaseClient, id: string): Promise<Place | null> {
  // A malformed id in a URL is "no such Place", not a database error.
  if (!UUID_PATTERN.test(id)) return null;
  const { data, error } = await client
    .from('places')
    .select('id, name, description, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    description: data.description,
    attributes: {
      indoorOutdoor: data.indoor_outdoor,
      rainShelter: data.rain_shelter,
      seating: data.seating,
      toiletOrCafe: data.toilet_or_cafe,
      transportStop: data.transport_stop,
    },
  };
}

export type Season = 'all-year' | 'outdoor-season';

/**
 * Club rule (ADR-0007): the club meets outdoors May to September, indoors only otherwise.
 * Keep it one unbroken run of months in order: outdoorSeasonText names only the first and last.
 */
export const OUTDOOR_SEASON_MONTHS = [5, 6, 7, 8, 9];

/** Season is derived from indoor/outdoor, never stored (ADR-0007). */
export function seasonOf(indoorOutdoor: IndoorOutdoor): Season | null {
  if (indoorOutdoor === 'indoor') return 'all-year';
  if (indoorOutdoor === 'outdoor') return 'outdoor-season';
  return null;
}

// The club meets in Helsinki, so the month is Helsinki's, wherever the code runs.
const helsinkiMonth = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Helsinki', month: 'numeric' });

export function isOutOfSeason(indoorOutdoor: IndoorOutdoor, date: Date): boolean {
  if (seasonOf(indoorOutdoor) !== 'outdoor-season') return false;
  return !OUTDOOR_SEASON_MONTHS.includes(Number(helsinkiMonth.format(date)));
}

const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });

/** The outdoor season for people to read, e.g. "May–September", built from the club rule. */
export function outdoorSeasonText(): string {
  const name = (month: number) => monthName.format(Date.UTC(2000, month - 1, 1));
  return `${name(OUTDOOR_SEASON_MONTHS[0])}–${name(OUTDOOR_SEASON_MONTHS[OUTDOOR_SEASON_MONTHS.length - 1])}`;
}
