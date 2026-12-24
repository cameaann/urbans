import type { Point } from '@/lib/place-library';

/**
 * Searching the map by name, so a person adding a Place finds it without knowing its
 * coordinates. The search runs on Digitransit, the Finnish public transport geocoder
 * (ADR-0014). It needs a key, so only the server calls it: the browser asks our own
 * `/map-search` route, through `map-search-client.ts`.
 */

/** One answer to a search: what it is called, where it is, and its point on the map. */
export type MapSuggestion = {
  /** Stable across one search's answers, for React keys and the list's option ids. */
  id: string;
  name: string;
  /** Street, district and city, as far as they are known, e.g. "Kaivopuisto, Helsinki". */
  detail: string;
  /** The address to keep with a Place, e.g. "Kuusilahdenkuja 1, 00340 Helsinki"; see addressOf. */
  address: string | null;
  point: Point;
};

/** What a call to the service needs; `fetchImpl` replaces the network in tests. */
export type SearchOptions = { key: string; fetchImpl?: typeof fetch; signal?: AbortSignal };

const SERVICE_URL = 'https://api.digitransit.fi/geocoding/v1/';

/** How near, in kilometres, an address must be to say where a point is; none is nearer out at sea. */
const ADDRESS_RADIUS_KM = 0.25;

/**
 * The address nearest to `point`, for a point set by a click on the map; null where
 * the service knows of none nearby (out at sea, say).
 */
export async function addressAt(point: Point, options: SearchOptions): Promise<string | null> {
  const features = await ask('reverse', {
    'point.lat': point.latitude,
    'point.lon': point.longitude,
    'boundary.circle.radius': ADDRESS_RADIUS_KM,
    layers: 'address',
    size: 1,
  }, options);
  return features.length ? addressOf(features[0].properties ?? {}) : null;
}

// The Helsinki metropolitan area (Espoo, Helsinki, Vantaa and around), where the club meets.
// Without it the service answers from the whole of Finland.
const HELSINKI_REGION = { west: 24.5, south: 60.05, east: 25.35, north: 60.45 };
const HELSINKI_CENTRE = { latitude: 60.17, longitude: 24.94 };
const AROUND_HELSINKI = {
  'boundary.rect.min_lon': HELSINKI_REGION.west,
  'boundary.rect.min_lat': HELSINKI_REGION.south,
  'boundary.rect.max_lon': HELSINKI_REGION.east,
  'boundary.rect.max_lat': HELSINKI_REGION.north,
  // Within the region, nearer the centre first.
  'focus.point.lat': HELSINKI_CENTRE.latitude,
  'focus.point.lon': HELSINKI_CENTRE.longitude,
};

/** Fewer letters than this match too much to be useful, and only load the service. */
export const MIN_SEARCH_LENGTH = 3;

const MAX_SUGGESTIONS = 6;

/** From 0 to 1, how sure the full search must be: below this its answers have little to do with the question. */
const MIN_CONFIDENCE = 0.9;

/** Places matching `query` around Helsinki, best first; none for a query that is too short. */
export async function searchTheMap(query: string, options: SearchOptions): Promise<MapSuggestion[]> {
  const text = query.trim();
  if (text.length < MIN_SEARCH_LENGTH) return [];
  // Stops, stations and city bikes are left out: they would crowd out the places themselves.
  // So would house numbers, until one is typed: "Suomenlinna" would give only "Suomenlinna D 9",
  // "Suomenlinna D 8" and so on.
  const layers = /\d/.test(text) ? 'address,venue,street,neighbourhood' : 'venue,street,neighbourhood';
  const found = suggestionsFrom(await ask('autocomplete', { text, layers, ...AROUND_HELSINKI }, options));
  if (found.length) return found.slice(0, MAX_SUGGESTIONS);
  // Suggestions know mostly Finnish names; the slower full search knows English ones too
  // ("Suomenlinna Church"), but also gives loose matches.
  const looser = await ask('search', { text, layers, size: 10, ...AROUND_HELSINKI }, options);
  return suggestionsFrom(looser.filter(({ properties }) => Number(properties?.confidence) >= MIN_CONFIDENCE)).slice(0, MAX_SUGGESTIONS);
}

/**
 * The point of an address typed, e.g. "Mannerheiminaukio 2, 00100 Helsinki": only for a
 * place found on that street, and with that house number when one is typed. Anything
 * looser (a city, half a word, another number) gives null, so a Place is never moved to
 * whatever the search happens to rank first.
 */
export async function pointOfAddress(address: string, options: SearchOptions): Promise<Point | null> {
  const typed = address.normalize('NFC').trim().toLowerCase();
  if (typed.length < MIN_SEARCH_LENGTH) return null;
  // A house number: digits, perhaps with a letter ("2", "14 b"); a five-digit postcode is not one.
  const number = /(?:^|[\s,])(\d{1,4}\s?[a-z]?)(?=$|[\s,])/.exec(typed)?.[1].replace(/\s/g, '');
  const features = await ask('search', { text: address.trim(), layers: 'address,street', size: 10, ...AROUND_HELSINKI }, options);
  for (const feature of features) {
    const { street: foundStreet, number: foundNumber } = streetOf(feature.properties ?? {});
    const street = foundStreet.toLowerCase();
    if (!street || !typed.includes(street)) continue;
    if (number) {
      // "c 43" on Suomenlinna is typed "C 43" or just "43".
      const found = foundNumber.toLowerCase().replace(/\s/g, '');
      if (!found || !(found === number || found.endsWith(number))) continue;
    }
    const point = pointOf(feature.geometry?.coordinates);
    if (point) return point;
  }
  return null;
}

/** The service's answers to one question, best first. Fails when the service fails. */
async function ask(
  endpoint: 'autocomplete' | 'search' | 'reverse',
  params: Record<string, string | number>,
  { key, fetchImpl = fetch, signal }: SearchOptions,
): Promise<Feature[]> {
  const url = new URL(endpoint, SERVICE_URL);
  for (const [name, value] of Object.entries({ ...params, lang: 'en' })) url.searchParams.set(name, String(value));
  // In a header, not the address, so the key does not end up in logs of addresses.
  const response = await fetchImpl(url, { signal, headers: { 'digitransit-subscription-key': key } });
  if (!response.ok) throw new Error(`The map search answered ${response.status}.`);
  const features = ((await response.json()) as { features?: unknown })?.features;
  return Array.isArray(features) ? (features as Feature[]) : [];
}

type Feature = {
  properties?: Record<string, unknown>;
  geometry?: { coordinates?: unknown } | null;
};

function suggestionsFrom(features: Feature[]): MapSuggestion[] {
  const seen = new Set<string>();
  const suggestions: MapSuggestion[] = [];
  for (const feature of features) {
    const properties = feature.properties ?? {};
    const name = textOf(properties.name);
    const point = pointOf(feature.geometry?.coordinates);
    if (!name || !point) continue;
    const detail = detailOf(properties, name);
    // One place can come from two sources (OpenStreetMap and the address register). Two rows
    // that read the same would not help the person choose, so the better match stands for both.
    const shown = `${name}|${detail}`;
    if (seen.has(shown)) continue;
    seen.add(shown);
    const id = textOf(properties.gid) || `${name}@${point.latitude},${point.longitude}`;
    suggestions.push({ id, name, detail, address: addressOf(properties), point });
  }
  return suggestions;
}

/**
 * The street and house number, as far as they are known. An address or a street may give
 * them only in its name: "Mannerheiminaukio 2".
 */
function streetOf(properties: Record<string, unknown>): { street: string; number: string } {
  const street = textOf(properties.street);
  if (street) return { street, number: textOf(properties.housenumber) };
  const name = textOf(properties.name);
  if (properties.layer === 'street') return { street: name, number: '' };
  if (properties.layer !== 'address') return { street: '', number: '' };
  const parts = /^(.*\D)\s+(\d+\s?\S*)$/.exec(name);
  return parts ? { street: parts[1], number: parts[2] } : { street: name, number: '' };
}

/**
 * An address as people in Finland write it: street and number, then postcode and city,
 * e.g. "Kuusilahdenkuja 1, 00340 Helsinki". A place with no street (a park) gives its
 * neighbourhood. Null when nothing nearer than a city is known.
 */
function addressOf(properties: Record<string, unknown>): string | null {
  const { street, number } = streetOf(properties);
  const where = street ? [street, number].filter(Boolean).join(' ') : textOf(properties.neighbourhood);
  // A city alone does not say where a Place is.
  if (!where) return null;
  const town = [postcodeOf(properties), cityOf(properties)].filter(Boolean).join(' ');
  return [where, town].filter(Boolean).join(', ');
}

function cityOf(properties: Record<string, unknown>): string {
  return textOf(properties.localadmin) || textOf(properties.locality);
}

/** The service documents the postcode as a number, which would lose the zeros of "00100". */
function postcodeOf(properties: Record<string, unknown>): string {
  const postcode = textOf(properties.postalcode);
  return postcode && postcode.padStart(5, '0');
}

/** GeoJSON gives [longitude, latitude]: the other way round from how people say it. */
function pointOf(coordinates: unknown): Point | null {
  if (!Array.isArray(coordinates)) return null;
  const [longitude, latitude] = coordinates;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

/** Where a suggestion is, and that it is a neighbourhood when it is one, not a place of that name. */
function detailOf(properties: Record<string, unknown>, name: string): string {
  const { street, number } = streetOf(properties);
  const address = [street, number].filter(Boolean).join(' ');
  const parts = [address === name ? '' : address, textOf(properties.neighbourhood), cityOf(properties)];
  // The same word twice in a row says nothing more.
  const shown: string[] = [];
  for (const part of parts) if (part && part !== shown[shown.length - 1]) shown.push(part);
  const kind = properties.layer === 'neighbourhood' ? 'Neighbourhood' : '';
  return [kind, shown.join(', ')].filter(Boolean).join(' · ') || name;
}

function textOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}
