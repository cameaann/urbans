import type { SupabaseClient } from '@supabase/supabase-js';
import {
  calendarDateText,
  helsinkiCalendarDate,
  isCalendarDate,
  refusedOr,
  UNIQUE_VIOLATION,
  WriteRefused,
  type CalendarDate,
} from '@/lib/place-library';

/** What was typed cannot be a Past meetup; the message says why, in words to show the person. */
export class InvalidPastMeetup extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'InvalidPastMeetup';
  }
}

/** A Past meetup as an Organizer types it in; the Instagram link may be left empty. */
export type NewPastMeetup = { date: string; instagramUrl: string | null };

/**
 * Records that the club sketched at an approved Place on a date (ADR-0010). Public at once.
 * Organizers only: WriteRefused for anyone else, and for a pending Place. A date that has not
 * come yet, a link that is not to Instagram, and a second Past meetup at the Place on the same
 * date are refused with InvalidPastMeetup.
 */
export async function addPastMeetup(client: SupabaseClient, placeId: string, meetup: NewPastMeetup): Promise<void> {
  const date = checkedDate(meetup.date);
  const { error } = await client
    .from('past_meetups')
    .insert({ place_id: placeId, date, instagram_url: checkedInstagramUrl(meetup.instagramUrl) });
  if (!error) return;
  if (error.code === UNIQUE_VIOLATION) {
    throw new InvalidPastMeetup(`The meetup on ${calendarDateText(date)} is already recorded here.`, { cause: error });
  }
  throw refusedOr(error, 'add a Past meetup');
}

/**
 * Deletes the Past meetup at a Place on a date; there is at most one. Organizers only
 * (WriteRefused for anyone else). If another Organizer has deleted it already, nothing is left to do.
 */
export async function deletePastMeetup(client: SupabaseClient, placeId: string, date: CalendarDate): Promise<void> {
  const { data, error } = await client
    .from('past_meetups')
    .delete()
    .eq('place_id', placeId)
    .eq('date', date)
    .select('id');
  if (error) throw refusedOr(error, 'delete a Past meetup');
  if (data.length > 0) return;
  // Row-level security skips rows a person may not delete rather than raising an error, so
  // nothing deleted means either that, or that the Past meetup is gone already.
  const { data: isOrganizer, error: roleError } = await client.rpc('is_organizer');
  if (roleError) throw roleError;
  if (!isOrganizer) throw new WriteRefused('delete a Past meetup');
}

function checkedDate(date: string): CalendarDate {
  if (!isCalendarDate(date)) throw new InvalidPastMeetup('Pick the date of the meetup.');
  // "YYYY-MM-DD" strings compare the same way as the dates they name.
  if (date > helsinkiCalendarDate(new Date())) {
    throw new InvalidPastMeetup('This date has not come yet. A Past meetup is one that has taken place.');
  }
  return date;
}

/** The link as it is stored, always https; null if none was typed. A link copied without "https://" is taken too. */
function checkedInstagramUrl(typed: string | null): string | null {
  const text = typed?.trim() ?? '';
  if (text === '') return null;
  const address = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || !/^https?:$/.test(url.protocol) || !/^(www\.)?instagram\.com$/.test(url.hostname)) {
    throw new InvalidPastMeetup('The link must be to Instagram, such as https://www.instagram.com/p/…');
  }
  url.protocol = 'https:';
  return url.href;
}
