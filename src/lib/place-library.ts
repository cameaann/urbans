import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';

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
  /** A pending Place is on the map only for its author and Organizers, drawn apart. */
  status: PlaceStatus;
};

/**
 * The Places on the map for this client: approved ones for everyone, and the pending ones
 * row-level security lets it read (its own for a Participant, all for an Organizer).
 */
export async function listPlacesForMap(client: SupabaseClient): Promise<MapPlace[]> {
  return readAllRows((from, to) =>
    client.from('places').select('id, name, latitude, longitude, status').order('name').order('id').range(from, to),
  );
}

/**
 * Rows per request. The API returns at most `max_rows` (1000, in supabase/config.jsonc and the
 * cloud default) and cuts the rest without an error, so every list is read in pages.
 * A page shorter than this is the last one, so it must not be more than `max_rows`.
 */
export const PAGE_ROWS = 1000;

/**
 * Every row of a read, page by page (issue #18). `page` reads rows from..to, both included,
 * and must order them fully (end with a unique column such as id), so that no row falls
 * between two pages.
 */
async function readAllRows<Row>(
  page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: PostgrestError | null }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE_ROWS - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE_ROWS) return rows;
  }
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

/** A point on the map. */
export type Point = { latitude: number; longitude: number };

/**
 * Approved: public. Pending: a Participant's new Place, a submission that only its author and
 * Organizers see until an Organizer approves it (ADR-0009).
 */
export type PlaceStatus = 'approved' | 'pending';

/** The one optional picture of a Place, a photo or a sketch, with its author's name (ADR-0008). */
export type PlaceImage = {
  /** Its public address in Supabase Storage. */
  url: string;
  /** Shown on the card: "by Anna". */
  author: string;
};

/** The Supabase Storage bucket that holds Place images; public, so an image opens by its URL. */
export const PLACE_IMAGES_BUCKET = 'place-images';

/** The private bucket of images waiting for approval: only their uploader and Organizers open them. */
export const PENDING_PLACE_IMAGES_BUCKET = 'pending-place-images';

/** The public address of a stored Place image. */
export function placeImageUrl(client: SupabaseClient, path: string): string {
  return client.storage.from(PLACE_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** A new path for a file of this Place in the public bucket, as the database checks it: "<place id>/<random id>.jpg". */
export function newPlaceImagePath(placeId: string): string {
  // A new file each time, never written over: a cached copy of the old image can't show under the new one.
  return `${placeId.toLowerCase()}/${crypto.randomUUID()}.jpg`;
}

/**
 * Deletes the file of an image that is no longer used: replaced, removed, approved (its pending
 * copy) or rejected. The change itself is already saved, so a failure here is logged rather than
 * shown: the person did what they meant to, and the file only takes space.
 */
export async function deletePlaceImageFile(
  client: SupabaseClient,
  path: string,
  bucket: typeof PLACE_IMAGES_BUCKET | typeof PENDING_PLACE_IMAGES_BUCKET = PLACE_IMAGES_BUCKET,
): Promise<void> {
  const { error } = await client.storage.from(bucket).remove([path]);
  if (error) console.error(`Could not delete the file ${path} in ${bucket}:`, error);
}

export type Place = {
  id: string;
  name: string;
  status: PlaceStatus;
  point: Point;
  /**
   * Street and number, postcode and city, e.g. "Kuusilahdenkuja 1, 00340 Helsinki": what
   * tells two Places of one name apart. Null for seeded Places until someone edits them.
   */
  address: string | null;
  description: string | null;
  attributes: PlaceAttributes;
  /** Null for a Place without an image yet. */
  image: PlaceImage | null;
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
  // The club meets only at approved Places, so a pending one is no choice for the next meetup.
  const data = await readAllRows((from, to) =>
    client
      .from('places')
      .select('id, name, past_meetups (date)')
      .eq('status', 'approved')
      .order('name')
      .order('id')
      .range(from, to),
  );
  const places = data.map((place) => ({
    id: place.id,
    name: place.name,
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

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One Place for its page, or null if there is none this client may read. */
export async function getPlace(client: SupabaseClient, id: string): Promise<Place | null> {
  // A malformed id in a URL is "no such Place", not a database error.
  if (!UUID_PATTERN.test(id)) return null;
  const { data, error } = await client
    .from('places')
    .select(
      'id, name, status, latitude, longitude, address, description, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop, image_path, image_author, past_meetups (date, instagram_url)',
    )
    .eq('id', id)
    .order('date', { referencedTable: 'past_meetups', ascending: false })
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    status: data.status,
    point: { latitude: data.latitude, longitude: data.longitude },
    address: data.address,
    description: data.description,
    attributes: attributesFromColumns(data),
    image: imageFromColumns(client, data),
    pastMeetups: data.past_meetups.map((meetup) => ({ date: meetup.date, instagramUrl: meetup.instagram_url })),
  };
}

/**
 * What became of a write: applied at once (an Organizer's), or saved as a submission
 * that waits for an Organizer (a Participant's, ADR-0009).
 */
export type WriteOutcome = 'applied' | 'submitted';

/**
 * The database refused a write: no one is signed in, or the person may not make this change.
 * Row-level security decides (ADR-0002); this only names its answer.
 */
export class WriteRefused extends Error {
  constructor(what: string, options?: ErrorOptions) {
    super(`Not allowed to ${what}.`, options);
    this.name = 'WriteRefused';
  }
}

/**
 * The Place is already on the map: an approved Place with the same name, ignoring capitals
 * and spaces, stands close by (ADR-0013). `existing` is that Place, to open instead.
 */
export class DuplicatePlace extends Error {
  constructor(
    readonly existing: { id: string; name: string },
    options?: ErrorOptions,
  ) {
    super(`${existing.name} is already on the map here.`, options);
    this.name = 'DuplicatePlace';
  }
}

// Postgres "insufficient_privilege": a missing grant, or a row-level security policy saying no.
export const INSUFFICIENT_PRIVILEGE = '42501';
// Postgres "unique_violation": here, the database's check against a second copy of a Place.
export const UNIQUE_VIOLATION = '23505';

export function refusedOr(error: PostgrestError, what: string): Error {
  if (error.code === INSUFFICIENT_PRIVILEGE) return new WriteRefused(what, { cause: error });
  // The check names the Place already there: its id in details, its name in hint.
  if (error.code === UNIQUE_VIOLATION && error.details && error.hint) {
    return new DuplicatePlace({ id: error.details, name: error.hint }, { cause: error });
  }
  return error;
}

/** What a person typed cannot be a Place; the message says why, in words to show them. */
export class InvalidPlace extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidPlace';
  }
}

function checkedName(name: string): string {
  const tidy = tidyName(name);
  if (tidy === '') throw new InvalidPlace('A Place needs a name.');
  return tidy;
}

/** An address as it is stored: tidied like a name. Every Place added or edited in the app has one. */
function checkedAddress(address: string): string {
  const tidy = tidyName(address);
  if (tidy === '') throw new InvalidPlace('A Place needs an address.');
  return tidy;
}

function checkPoint(latitude: number, longitude: number) {
  if (!isNumberBetween(latitude, -90, 90) || !isNumberBetween(longitude, -180, 180)) {
    throw new InvalidPlace('Pick the point on the map.');
  }
}

/** A new Place: a name, an address and a point; everything else may stay "not known yet". */
export type NewPlace = {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};

/**
 * Adds a Place: approved at once for an Organizer, a pending Place (a submission) for a
 * Participant (ADR-0009). A second copy of a Place on the map is refused with DuplicatePlace
 * (ADR-0013).
 */
export async function addPlace(
  client: SupabaseClient,
  place: NewPlace,
): Promise<{ placeId: string; outcome: WriteOutcome }> {
  const name = checkedName(place.name);
  const address = checkedAddress(place.address);
  checkPoint(place.latitude, place.longitude);
  // Asking only picks the status to send: row-level security lets a Participant insert
  // nothing but a pending Place, whatever is sent.
  const { data: isOrganizer, error: roleError } = await client.rpc('is_organizer');
  if (roleError) throw roleError;
  const status: PlaceStatus = isOrganizer ? 'approved' : 'pending';
  const { data, error } = await client
    .from('places')
    .insert({ name, address, latitude: place.latitude, longitude: place.longitude, status })
    .select('id, status')
    .single();
  if (error) throw refusedOr(error, 'add a Place');
  return { placeId: data.id, outcome: outcomeOf(data.status) };
}

/** An approved Place was written directly; a pending one is still a submission. */
function outcomeOf(status: PlaceStatus): WriteOutcome {
  return status === 'approved' ? 'applied' : 'submitted';
}

/**
 * A change to a Place: only the fields given are changed. An attribute set to null goes
 * back to "not known yet"; a field left out (undefined) stays as it is.
 */
export type PlaceChange = Partial<PlaceAttributes> & {
  name?: string;
  /** A Place's address can be changed, not taken away. */
  address?: string;
  latitude?: number;
  longitude?: number;
  description?: string | null;
};

/** The fields of a Place that its edit form shows. */
export type PlaceFormValues = {
  name: string;
  /** Null for a Place that has none yet (seeded Places). */
  address: string | null;
  description: string | null;
  latitude: number;
  longitude: number;
  attributes: PlaceAttributes;
};

/** What the edit form shows of a Place, and what a change to it is compared with. */
export function formValuesOf(place: Place): PlaceFormValues {
  const { name, address, description, point, attributes } = place;
  return { name, address, description, ...point, attributes };
}

/**
 * What an edit form changed: only the fields that differ, once tidied, from the values the
 * form was opened with. Sending only these keeps a newer edit by someone else to the other
 * fields, rather than writing the old values back over it.
 */
export function changesFrom(openedWith: PlaceFormValues, submitted: PlaceFormValues): PlaceChange {
  const change: PlaceChange = {};
  if (tidyName(submitted.name) !== tidyName(openedWith.name)) change.name = submitted.name;
  // An emptied address is sent too (so it is refused), unless there was none to begin with.
  if (tidyName(submitted.address ?? '') !== tidyName(openedWith.address ?? '')) change.address = submitted.address ?? '';
  if (tidyDescription(submitted.description) !== tidyDescription(openedWith.description)) {
    change.description = submitted.description;
  }
  // A point is one thing: if it moved at all, both coordinates are sent, so a newer move by
  // someone else is never half kept. A broken coordinate (NaN) never equals the old one,
  // so it is sent and refused.
  if (submitted.latitude !== openedWith.latitude || submitted.longitude !== openedWith.longitude) {
    change.latitude = submitted.latitude;
    change.longitude = submitted.longitude;
  }
  for (const attribute of Object.keys(submitted.attributes) as (keyof PlaceAttributes)[]) {
    if (submitted.attributes[attribute] !== openedWith.attributes[attribute]) {
      Object.assign(change, { [attribute]: submitted.attributes[attribute] });
    }
  }
  return change;
}

/**
 * Changes a Place, field by field. A change with no fields changes nothing. A Participant's
 * change to an approved Place is saved as their pending edit (ADR-0009), joining the one they
 * already have waiting; the Place itself stays as it is until an Organizer approves the edit.
 */
export async function updatePlace(
  client: SupabaseClient,
  placeId: string,
  change: PlaceChange,
): Promise<{ outcome: WriteOutcome }> {
  const columns = placeColumns(change);
  // An edit form saved with nothing changed: there is nothing to write.
  if (Object.keys(columns).length === 0) return { outcome: 'applied' };
  const { data, error } = await client
    .from('places')
    .update(columns)
    .eq('id', placeId)
    .select('status');
  if (error) throw refusedOr(error, 'change this Place');
  // An author's change to their pending Place is still a submission.
  if (data.length > 0) return { outcome: outcomeOf(data[0].status) };
  // Row-level security skips rows a person may not update rather than raising an error, so
  // this person may not write the Place directly: what they can do is suggest the change. The
  // database refuses that too if there is no approved Place with this id.
  const { error: suggestError } = await client.rpc('suggest_place_edit', { place_id: placeId, changes: columns });
  if (suggestError) throw refusedOr(suggestError, 'change this Place');
  return { outcome: 'submitted' };
}

/** The Place as it would be with the change: what its author sees in the edit form while the change waits. */
export function withChange(place: Place, change: PlaceChange): Place {
  const { name, address, description, latitude, longitude, ...attributes } = change;
  return {
    ...place,
    name: name ?? place.name,
    address: address ?? place.address,
    // Null is a change of its own: the description is taken away.
    description: description === undefined ? place.description : description,
    point: { latitude: latitude ?? place.point.latitude, longitude: longitude ?? place.point.longitude },
    attributes: { ...place.attributes, ...attributes },
  };
}

/** The change this person has waiting for approval on an approved Place, or null if none. */
export async function pendingEditBy(client: SupabaseClient, personId: string, placeId: string): Promise<PlaceChange | null> {
  if (!UUID_PATTERN.test(placeId)) return null;
  const { data, error } = await client
    .from('place_edits')
    .select('changes')
    .eq('place_id', placeId)
    .eq('created_by', personId)
    .maybeSingle();
  if (error) throw error;
  return data ? changeFromColumns(data.changes) : null;
}

/** A new Place a Participant added: a pending Place. */
export type NewPlaceSubmission = {
  kind: 'new-place';
  placeId: string;
  name: string;
  address: string | null;
  /** The image sent with it, approved or rejected together with the Place; null if there is none. */
  image: WaitingImage | null;
  /** The day it was submitted, in Helsinki. */
  submittedOn: CalendarDate;
};

/** What a Participant would change in an approved Place: a pending edit. */
export type EditSubmission = {
  kind: 'edit';
  /** A new one each time its author changes it, so nobody approves an edit they have not seen. */
  editId: string;
  placeId: string;
  /** The Place's name and address now, before the change. */
  name: string;
  address: string | null;
  /** The values now, to show next to the new ones. */
  current: PlaceFormValues;
  change: PlaceChange;
  /** The day the edit was begun, in Helsinki; its author may have added to it since. */
  submittedOn: CalendarDate;
};

/** An image that waits for an Organizer. */
export type WaitingImage = {
  /** A new one each time its author sends another image, so nobody approves an image they have not seen. */
  imageId: string;
  /** The file in the private bucket; pendingImageUrls gives an address to show it by. */
  imagePath: string;
  imageAuthor: string;
  /** The image it would replace, or null if the Place has none. */
  current: PlaceImage | null;
};

/** An image a Participant would add to an approved Place, or put in place of the one there: a pending image. */
export type ImageSubmission = WaitingImage & {
  kind: 'image';
  placeId: string;
  name: string;
  address: string | null;
  /** The day it was submitted, in Helsinki. */
  submittedOn: CalendarDate;
};

/** Something a Participant added or changed that waits for an Organizer (ADR-0009). */
export type Submission = NewPlaceSubmission | EditSubmission | ImageSubmission;

/** Which submission to approve or reject. */
export type SubmissionRef =
  | (Pick<NewPlaceSubmission, 'kind' | 'placeId'> & {
      /** The image seen with the Place, if there was one: approving is refused if another waits by now. */
      imageId?: string;
    })
  | Pick<EditSubmission, 'kind' | 'editId'>
  | Pick<ImageSubmission, 'kind' | 'imageId'>;

/** How long an address of a pending image works: long enough to look through the list. */
const PENDING_IMAGE_URL_SECONDS = 60 * 60;

/**
 * Addresses that show pending images for an hour, by their paths. A file that cannot be read
 * by this client, or is not there, is left out.
 */
export async function pendingImageUrls(client: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await client.storage
    .from(PENDING_PLACE_IMAGES_BUCKET)
    .createSignedUrls(paths, PENDING_IMAGE_URL_SECONDS);
  if (error) throw error;
  return new Map(data.flatMap(({ path, signedUrl }) => (path && signedUrl ? [[path, signedUrl] as const] : [])));
}

/** The image this person has waiting for approval for a Place, or null if none. */
export async function pendingImageBy(client: SupabaseClient, personId: string, placeId: string): Promise<PlaceImage | null> {
  if (!UUID_PATTERN.test(placeId)) return null;
  const { data, error } = await client
    .from('place_image_submissions')
    .select('image_path, image_author')
    .eq('place_id', placeId)
    .eq('created_by', personId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const url = (await pendingImageUrls(client, [data.image_path])).get(data.image_path);
  return url ? { url, author: data.image_author } : null;
}

/**
 * The image that waits together with a pending Place, for its author and Organizers, or null if
 * none: once the Place is approved, this is its image.
 */
export async function imageOfPendingPlace(client: SupabaseClient, placeId: string): Promise<PlaceImage | null> {
  if (!UUID_PATTERN.test(placeId)) return null;
  // Only a Place's author can send an image for it while it waits, so there is at most one.
  const { data, error } = await client
    .from('place_image_submissions')
    .select('image_path, image_author')
    .eq('place_id', placeId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const url = (await pendingImageUrls(client, [data.image_path])).get(data.image_path);
  return url ? { url, author: data.image_author } : null;
}

/**
 * The submissions waiting for approval, oldest first: all of them for an Organizer, one's own
 * for a Participant, none for a reader with no login. Row-level security decides which.
 * An image sent for a Place that waits itself is part of that Place's submission.
 */
export async function listSubmissions(client: SupabaseClient): Promise<Submission[]> {
  const [places, edits, images] = await Promise.all([
    readAllRows((from, to) =>
      client
        .from('places')
        .select('id, name, address, created_at')
        .eq('status', 'pending')
        .order('created_at')
        .order('id')
        .range(from, to),
    ),
    readAllRows<PlaceEditRow>((from, to) =>
      client
        .from('place_edits')
        .select(
          'id, changes, created_at, places!inner (id, name, address, description, latitude, longitude, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop)',
        )
        .order('created_at')
        .order('id')
        .range(from, to)
        .overrideTypes<PlaceEditRow[], { merge: false }>(),
    ),
    readAllRows<PlaceImageSubmissionRow>((from, to) =>
      client
        .from('place_image_submissions')
        .select('id, image_path, image_author, created_at, places!inner (id, name, address, image_path, image_author)')
        .order('created_at')
        .order('id')
        .range(from, to)
        .overrideTypes<PlaceImageSubmissionRow[], { merge: false }>(),
    ),
  ]);
  const waitingImage = ({ id, image_path, image_author, places: place }: PlaceImageSubmissionRow): WaitingImage => ({
    imageId: id,
    imagePath: image_path,
    imageAuthor: image_author,
    current: imageFromColumns(client, place),
  });
  const pendingPlaceIds = new Set(places.map((place) => place.id));
  const imageOf = new Map(images.map((image) => [image.places.id, image]));
  const waiting: { since: Date; submission: Submission }[] = [
    ...places.map((place) => {
      const since = new Date(place.created_at);
      const image = imageOf.get(place.id);
      return {
        since,
        submission: {
          kind: 'new-place' as const,
          placeId: place.id,
          name: place.name,
          address: place.address,
          image: image ? waitingImage(image) : null,
          submittedOn: helsinkiCalendarDate(since),
        },
      };
    }),
    ...edits.map(({ id, changes, created_at, places: place }) => {
      const since = new Date(created_at);
      return {
        since,
        submission: {
          kind: 'edit' as const,
          editId: id,
          placeId: place.id,
          name: place.name,
          address: place.address,
          current: {
            name: place.name,
            address: place.address,
            description: place.description,
            latitude: place.latitude,
            longitude: place.longitude,
            attributes: attributesFromColumns(place),
          },
          change: changeFromColumns(changes),
          submittedOn: helsinkiCalendarDate(since),
        },
      };
    }),
    ...images.filter((image) => !pendingPlaceIds.has(image.places.id)).map((image) => {
      const { places: place } = image;
      const since = new Date(image.created_at);
      return {
        since,
        submission: {
          kind: 'image' as const,
          ...waitingImage(image),
          placeId: place.id,
          name: place.name,
          address: place.address,
          submittedOn: helsinkiCalendarDate(since),
        },
      };
    }),
  ];
  return waiting.sort((a, b) => a.since.getTime() - b.since.getTime()).map(({ submission }) => submission);
}

type AttributeColumns = {
  indoor_outdoor: IndoorOutdoor;
  rain_shelter: boolean | null;
  seating: boolean | null;
  toilet_or_cafe: boolean | null;
  transport_stop: boolean | null;
};

/** The columns of a Place that people edit. */
type EditableColumns = AttributeColumns & {
  name: string;
  address: string | null;
  description: string | null;
  latitude: number;
  longitude: number;
};

type PlaceEditRow = {
  id: string;
  changes: Partial<EditableColumns>;
  created_at: string;
  places: EditableColumns & { id: string };
};

type ImageColumns = { image_path: string | null; image_author: string | null };

type PlaceImageSubmissionRow = {
  id: string;
  image_path: string;
  image_author: string;
  created_at: string;
  places: ImageColumns & { id: string; name: string; address: string | null };
};

/** A Place's image from its columns, or null if it has none. */
function imageFromColumns(client: SupabaseClient, { image_path, image_author }: ImageColumns): PlaceImage | null {
  // The database never keeps an image without its author (places_image_has_author_and_consent).
  return image_path ? { url: placeImageUrl(client, image_path), author: image_author! } : null;
}

/**
 * The submission no longer waits: another Organizer has approved or rejected it already, or
 * the author has changed their edit or image, which now waits under a new id.
 */
export class SubmissionGone extends Error {
  constructor(options?: ErrorOptions) {
    super('This submission is no longer waiting for approval.', options);
    this.name = 'SubmissionGone';
  }
}

// Postgres "no_data_found": the approve and reject functions found nothing waiting.
export const NO_DATA_FOUND = 'P0002';

type Decision = 'approve' | 'reject';

async function decideSubmission(client: SupabaseClient, decision: Decision, submission: SubmissionRef): Promise<void> {
  const id =
    submission.kind === 'edit' ? submission.editId : submission.kind === 'image' ? submission.imageId : submission.placeId;
  // No submission can have a malformed id: as getPlace, nothing waits by that id.
  if (!UUID_PATTERN.test(id)) throw new SubmissionGone();
  switch (submission.kind) {
    case 'edit':
      await decide(client, decision, 'place_edit', { edit_id: id });
      return;
    case 'image':
      if (decision === 'approve') return approveImage(client, id);
      await deletePlaceImageFile(
        client,
        (await decide(client, decision, 'place_image', { submission_id: id }))!,
        PENDING_PLACE_IMAGES_BUCKET,
      );
      return;
    case 'new-place': {
      if (decision === 'approve') return approvePlace(client, id, submission.imageId);
      // Images waiting for the Place are deleted with it, so their files are looked up before.
      const waiting = await pendingImagePathsOf(client, id);
      const image = await decide(client, decision, 'place', { place_id: id });
      // reject_place returns the image of the Place it deleted, if it had one: its file goes too.
      if (image) await deletePlaceImageFile(client, image);
      for (const path of waiting) await deletePlaceImageFile(client, path, PENDING_PLACE_IMAGES_BUCKET);
    }
  }
}

/** Calls approve_<what> or reject_<what>; gives back the path of the file no longer used, if the function names one. */
async function decide(
  client: SupabaseClient,
  decision: Decision,
  what: 'place' | 'place_edit' | 'place_image',
  args: Record<string, string>,
): Promise<string | null> {
  const { data, error } = await client.rpc(`${decision}_${what}`, args);
  if (!error) return data as string | null;
  if (error.code === NO_DATA_FOUND) throw new SubmissionGone({ cause: error });
  throw refusedOr(error, `${decision} submissions`);
}

async function pendingImagePathsOf(client: SupabaseClient, placeId: string): Promise<string[]> {
  const { data, error } = await client.from('place_image_submissions').select('image_path').eq('place_id', placeId);
  if (error) throw error;
  return data.map((row) => row.image_path);
}

/**
 * The file goes from the private bucket to the public one before the database swaps the image,
 * so the Place never names a file that is not there. If the swap is refused, the copy goes.
 */
async function publishImage(
  client: SupabaseClient,
  imageId: string,
  approve: (publicPath: string) => Promise<string | null>,
): Promise<void> {
  // Before anything is copied: a Participant can read their own pending image, but not approve it.
  const { data: isOrganizer, error: roleError } = await client.rpc('is_organizer');
  if (roleError) throw roleError;
  if (!isOrganizer) throw new WriteRefused('approve submissions');
  const { data: waiting, error } = await client
    .from('place_image_submissions')
    .select('place_id, image_path')
    .eq('id', imageId)
    .maybeSingle();
  if (error) throw error;
  if (!waiting) throw new SubmissionGone();
  const publicPath = newPlaceImagePath(waiting.place_id);
  const { error: copyError } = await client.storage
    .from(PENDING_PLACE_IMAGES_BUCKET)
    .copy(waiting.image_path, publicPath, { destinationBucket: PLACE_IMAGES_BUCKET });
  if (copyError) throw copyError;
  let replaced: string | null;
  try {
    replaced = await approve(publicPath);
  } catch (refused) {
    await deletePlaceImageFile(client, publicPath);
    throw refused;
  }
  if (replaced) await deletePlaceImageFile(client, replaced);
  await deletePlaceImageFile(client, waiting.image_path, PENDING_PLACE_IMAGES_BUCKET);
}

async function approveImage(client: SupabaseClient, imageId: string): Promise<void> {
  await publishImage(client, imageId, (publicPath) =>
    decide(client, 'approve', 'place_image', { submission_id: imageId, public_path: publicPath }),
  );
}

/** The Place becomes public together with the image sent with it, if there is one. */
async function approvePlace(client: SupabaseClient, placeId: string, imageId: string | undefined): Promise<void> {
  if (imageId === undefined) {
    await decide(client, 'approve', 'place', { place_id: placeId });
    return;
  }
  if (!UUID_PATTERN.test(imageId)) throw new SubmissionGone();
  await publishImage(client, imageId, (publicPath) =>
    decide(client, 'approve', 'place', { place_id: placeId, image_id: imageId, public_path: publicPath }),
  );
}

/**
 * Approves a submission: a pending Place becomes public with the image sent with it, a pending edit's fields are written
 * over the Place's current values, its other fields left as they are, or a pending image takes
 * the place of the current one, whose file is deleted. Organizers only
 * (WriteRefused for anyone else); any Organizer may approve any submission. One that would make
 * a second copy of a Place on the map is refused with DuplicatePlace (ADR-0013), and still waits.
 */
export async function approveSubmission(client: SupabaseClient, submission: SubmissionRef): Promise<void> {
  await decideSubmission(client, 'approve', submission);
}

/**
 * Rejects a submission: a pending Place is deleted, with its image files if it has any, a
 * pending edit is deleted with nothing changed, and a pending image is deleted with its file,
 * the current one left as it is (ADR-0009). Organizers only, as approveSubmission.
 */
export async function rejectSubmission(client: SupabaseClient, submission: SubmissionRef): Promise<void> {
  await decideSubmission(client, 'reject', submission);
}

/** A description as it is stored: no spaces around it, and none at all rather than an empty one. */
function tidyDescription(description: string | null): string | null {
  const tidy = description?.trim() ?? '';
  return tidy === '' ? null : tidy;
}

/** The columns a PlaceChange sets; a field left out is not sent, so the database keeps it. */
function placeColumns(change: PlaceChange): Record<string, unknown> {
  // A point may change one coordinate at a time; whichever is given must be on the map.
  if (change.latitude !== undefined || change.longitude !== undefined) {
    checkPoint(change.latitude ?? 0, change.longitude ?? 0);
  }
  const columns = {
    name: change.name === undefined ? undefined : checkedName(change.name),
    address: change.address === undefined ? undefined : checkedAddress(change.address),
    latitude: change.latitude,
    longitude: change.longitude,
    description: change.description === undefined ? undefined : tidyDescription(change.description),
    indoor_outdoor: change.indoorOutdoor,
    rain_shelter: change.rainShelter,
    seating: change.seating,
    toilet_or_cafe: change.toiletOrCafe,
    transport_stop: change.transportStop,
  };
  return Object.fromEntries(Object.entries(columns).filter(([, value]) => value !== undefined));
}

/** The five attributes from their columns. */
function attributesFromColumns(columns: AttributeColumns): PlaceAttributes {
  return {
    indoorOutdoor: columns.indoor_outdoor,
    rainShelter: columns.rain_shelter,
    seating: columns.seating,
    toiletOrCafe: columns.toilet_or_cafe,
    transportStop: columns.transport_stop,
  };
}

/** The other way from placeColumns: a pending edit's columns as a change, only the fields it has. */
function changeFromColumns(columns: Partial<EditableColumns>): PlaceChange {
  const change: PlaceChange = {
    name: columns.name,
    address: columns.address ?? undefined,
    latitude: columns.latitude,
    longitude: columns.longitude,
    description: columns.description,
    indoorOutdoor: columns.indoor_outdoor,
    rainShelter: columns.rain_shelter,
    seating: columns.seating,
    toiletOrCafe: columns.toilet_or_cafe,
    transportStop: columns.transport_stop,
  };
  return Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));
}

/**
 * The reviewed list of Places and Past meetup dates taken from the club's WhatsApp
 * export (ADR-0006). Names, points and dates only: no member names, phone numbers
 * or message text.
 */
export type SeedList = {
  places: {
    name: string;
    latitude: number;
    longitude: number;
    pastMeetups: CalendarDate[];
  }[];
};

type SeedPlace = SeedList['places'][number];

const SEED_LIST_KEYS = ['places'];
const SEED_PLACE_KEYS = ['name', 'latitude', 'longitude', 'pastMeetups'];

/**
 * Checks a parsed seed list file. Anything beyond names, points and dates is refused,
 * so text copied from the chat cannot slip into the database or the repository.
 */
export function parseSeedList(data: unknown, today: Date = new Date()): SeedList {
  if (!isRecord(data) || !Array.isArray(data.places)) throw new Error('A seed list needs a "places" array.');
  refuseOtherKeys(data, SEED_LIST_KEYS, 'the seed list');
  const places = data.places.map((entry, index) => parseSeedPlace(entry, index, helsinkiCalendarDate(today)));
  // A second entry would be matched to the first by name and its point dropped without a word.
  const seen = new Set<string>();
  for (const { name } of places) {
    if (seen.has(nameKey(name))) throw new Error(`"${name}" is in the seed list twice; merge its dates into one entry.`);
    seen.add(nameKey(name));
  }
  return { places };
}

const helsinkiDateParts = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Helsinki',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The date in Helsinki, where the club meets, as "YYYY-MM-DD".
 * Built from its parts: no locale writes that shape by a rule one can rely on.
 */
export function helsinkiCalendarDate(moment: Date): CalendarDate {
  const parts = helsinkiDateParts.formatToParts(moment);
  const part = (type: 'year' | 'month' | 'day') => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function parseSeedPlace(entry: unknown, index: number, today: CalendarDate): SeedPlace {
  const where = `places[${index}]`;
  if (!isRecord(entry)) throw new Error(`${where} must be an object.`);
  refuseOtherKeys(entry, SEED_PLACE_KEYS, where);
  const { name, latitude, longitude, pastMeetups } = entry;
  if (typeof name !== 'string' || name.trim() === '') throw new Error(`${where}.name must be a non-empty string.`);
  if (!isNumberBetween(latitude, -90, 90)) throw new Error(`${where}.latitude must be a number from -90 to 90.`);
  if (!isNumberBetween(longitude, -180, 180)) throw new Error(`${where}.longitude must be a number from -180 to 180.`);
  if (!Array.isArray(pastMeetups)) throw new Error(`${where}.pastMeetups must be an array of dates.`);
  for (const date of pastMeetups) {
    if (!isCalendarDate(date)) throw new Error(`${where}.pastMeetups has "${date}", which is not a YYYY-MM-DD date.`);
    // The list is the club's history, so a date after today can only be a typo, such as 2062 for 2026.
    // "YYYY-MM-DD" strings compare the same way as the dates they name.
    if (date > today) throw new Error(`${where}.pastMeetups has "${date}", which has not come yet.`);
  }
  return { name: tidyName(name), latitude, longitude, pastMeetups };
}

/**
 * A name as it is stored: no spaces around it, single spaces inside, and letters such as
 * "ö" as one character (NFC), since macOS may save them as "o" plus a combining mark.
 */
function tidyName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/** What two Place names are compared by: capital letters and extra spaces don't count. */
function nameKey(name: string): string {
  return tidyName(name).toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function refuseOtherKeys(value: Record<string, unknown>, allowed: string[], where: string) {
  const other = Object.keys(value).filter((key) => !allowed.includes(key));
  if (other.length) throw new Error(`${where} may hold only ${allowed.join(', ')}; found ${other.join(', ')}.`);
}

function isNumberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function isCalendarDate(value: unknown): value is CalendarDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // Round-tripping through Date catches days that don't exist, such as 30 February.
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/**
 * Loads a SeedList. Seeded Places are approved, with every attribute "not known yet".
 * Safe to run again (issue #18):
 * - A Place the seed added before is found by the entry it came from (its seed key, the
 *   entry's name compared by nameKey), so an Organizer may rename or move it in the meantime.
 * - Otherwise an approved Place is matched by name, ignoring capital letters and extra spaces,
 *   and remembered as this entry's Place from then on.
 * - A matched Place is left as it is, point and name included, since people may have edited it.
 * - A Past meetup is matched by Place and date.
 * Needs a client that may write Places and Past meetups (the service key).
 */
export async function seedPlaces(
  client: SupabaseClient,
  list: SeedList,
): Promise<{ placesAdded: number; pastMeetupsAdded: number }> {
  let placesAdded = 0;
  let pastMeetupsAdded = 0;
  const { bySeedKey, approvedByName } = await placesForSeedMatching(client);
  for (const seed of list.places) {
    // parseSeedList already tidies names, but a list built in code may not have gone through it.
    const name = tidyName(seed.name);
    const seedKey = nameKey(name);
    let placeId = bySeedKey.get(seedKey) ?? null;
    if (placeId === null) {
      const match = approvedByName.get(seedKey);
      if (match) {
        placeId = match.id;
        // Remember the match, so a rename later does not lose it. A Place that another entry
        // already claimed keeps that entry's key, and this entry finds it by name again.
        if (match.seedKey === null) {
          await claimForSeedEntry(client, placeId, seedKey);
          match.seedKey = seedKey;
        }
      } else {
        placeId = await addSeededPlace(client, { ...seed, name }, seedKey);
        placesAdded++;
      }
      // A later entry of the same name goes to this Place, not to a second one.
      bySeedKey.set(seedKey, placeId);
    }
    if (seed.pastMeetups.length === 0) continue;
    // Skipped duplicates are not returned, so what comes back is what was added.
    const { data, error } = await client
      .from('past_meetups')
      .upsert(
        seed.pastMeetups.map((date) => ({ place_id: placeId, date })),
        { onConflict: 'place_id,date', ignoreDuplicates: true },
      )
      .select('id');
    if (error) throw error;
    pastMeetupsAdded += data.length;
  }
  return { placesAdded, pastMeetupsAdded };
}

type SeedMatch = { id: string; seedKey: string | null };

// Names are compared by nameKey, which the database can't do with a plain filter, so every
// Place is read once, in pages (the API cuts a read at 1000 rows).
// Only approved Places match by name: a Participant's pending Place of the same name keeps
// waiting for an Organizer, and the seeded one is added next to it as a duplicate to merge
// later. Of approved Places with the same name, the oldest one is the match.
async function placesForSeedMatching(
  client: SupabaseClient,
): Promise<{ bySeedKey: Map<string, string>; approvedByName: Map<string, SeedMatch> }> {
  const places = await readAllRows<{ id: string; name: string; status: PlaceStatus; seed_key: string | null }>(
    (from, to) =>
      client
        .from('places')
        .select('id, name, status, seed_key')
        .order('created_at', { ascending: false })
        // Places added in one statement share created_at; the id decides between them, so every run picks the same one.
        .order('id', { ascending: false })
        .range(from, to),
  );
  const bySeedKey = new Map<string, string>();
  const approvedByName = new Map<string, SeedMatch>();
  // Newest first, so the oldest Place of a name (the lowest id on a tie) is written last and wins.
  for (const place of places) {
    if (place.seed_key !== null) bySeedKey.set(place.seed_key, place.id);
    if (place.status === 'approved') approvedByName.set(nameKey(place.name), { id: place.id, seedKey: place.seed_key });
  }
  return { bySeedKey, approvedByName };
}

async function claimForSeedEntry(client: SupabaseClient, placeId: string, seedKey: string): Promise<void> {
  const { error } = await client.from('places').update({ seed_key: seedKey }).eq('id', placeId).is('seed_key', null);
  if (error) throw error;
}

async function addSeededPlace(client: SupabaseClient, seed: SeedPlace, seedKey: string): Promise<string> {
  const { data, error } = await client
    .from('places')
    .insert({
      name: seed.name,
      latitude: seed.latitude,
      longitude: seed.longitude,
      status: 'approved',
      seed_key: seedKey,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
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
