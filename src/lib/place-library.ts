import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The Place library: all reading and writing of Places, and of the Past meetups
 * held at them, goes through here.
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

/** A calendar date as the database keeps it, e.g. "2026-10-12"; no time, no time zone. */
export type CalendarDate = string;

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A calendar date for people to read, e.g. "12 Oct 2026".
 * Built by hand: Intl's short month varies by runtime ("Sep" or "Sept").
 */
export function calendarDateText(date: CalendarDate): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${SHORT_MONTHS[month - 1]} ${year}`;
}

/** The club's history at a Place in one line, e.g. "3 past meetups, last on 12 Oct 2026". */
export function pastMeetupsText(count: number, lastOn: CalendarDate | null): string {
  if (count === 0 || lastOn === null) return 'No past meetups yet';
  return `${count === 1 ? '1 past meetup' : `${count} past meetups`}, last on ${calendarDateText(lastOn)}`;
}

/** A record that the club sketched at a Place on a given date. */
export type PastMeetup = {
  date: CalendarDate;
  instagramUrl: string | null;
};

export type Place = {
  id: string;
  name: string;
  description: string | null;
  attributes: PlaceAttributes;
  /** Newest first. */
  pastMeetups: PastMeetup[];
};

/** A Place with the short of its club history, for "not visited for a while". */
export type PlacePastMeetupHistory = {
  id: string;
  name: string;
  pastMeetupCount: number;
  lastPastMeetupOn: CalendarDate | null;
};

/**
 * Places ordered by how long ago the club last sketched there: never visited first,
 * then the longest ago. Places with the same last date keep name order.
 */
export async function listPlacesNotVisitedForAWhile(client: SupabaseClient): Promise<PlacePastMeetupHistory[]> {
  const { data, error } = await client.from('places').select('id, name, past_meetups (date)').order('name');
  if (error) throw error;
  const places = data.map((place) => ({
    id: place.id,
    name: place.name,
    // Row-level security leaves out pending Past meetups for readers who may not see them.
    pastMeetupCount: place.past_meetups.length,
    // "YYYY-MM-DD" strings sort the same way as the dates they name.
    lastPastMeetupOn: place.past_meetups.reduce<CalendarDate | null>(
      (last, { date }) => (last === null || date > last ? date : last),
      null,
    ),
  }));
  // Array.prototype.sort is stable, so name order survives within equal dates.
  return places.sort((a, b) => {
    if (a.lastPastMeetupOn === b.lastPastMeetupOn) return 0;
    if (a.lastPastMeetupOn === null) return -1;
    if (b.lastPastMeetupOn === null) return 1;
    return a.lastPastMeetupOn < b.lastPastMeetupOn ? -1 : 1;
  });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One Place for its page, or null if there is none this client may read. */
export async function getPlace(client: SupabaseClient, id: string): Promise<Place | null> {
  // A malformed id in a URL is "no such Place", not a database error.
  if (!UUID_PATTERN.test(id)) return null;
  const { data, error } = await client
    .from('places')
    .select(
      'id, name, description, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop, past_meetups (date, instagram_url)',
    )
    .eq('id', id)
    .order('date', { referencedTable: 'past_meetups', ascending: false })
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
    // Row-level security leaves out pending Past meetups for readers who may not see them.
    pastMeetups: data.past_meetups.map((meetup) => ({ date: meetup.date, instagramUrl: meetup.instagram_url })),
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
