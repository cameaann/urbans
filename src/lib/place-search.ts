import type { Point } from '@/lib/place-library';

/**
 * Searching the map by name, so a person adding a Place finds it without knowing its
 * coordinates. The search runs on Photon, an OpenStreetMap search made for suggestions
 * while typing, with no key (ADR-0012). It runs in the browser, as the person types.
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

const SEARCH_URL = 'https://photon.komoot.io/api/';
const REVERSE_URL = 'https://photon.komoot.io/reverse';

/**
 * The address of what stands at `point`, for a point set by a click on the map; null where
 * the service knows of nothing (out at sea, say).
 */
export async function addressAt(
  point: Point,
  { fetchImpl = fetch, signal }: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {},
): Promise<string | null> {
  const url = new URL(REVERSE_URL);
  url.searchParams.set('lat', String(point.latitude));
  url.searchParams.set('lon', String(point.longitude));
  url.searchParams.set('lang', 'en');
  url.searchParams.set('limit', '1');
  const response = await fetchImpl(url, { signal });
  if (!response.ok) throw new Error(`The map search answered ${response.status}.`);
  const features = ((await response.json()) as { features?: PhotonFeature[] })?.features;
  if (!Array.isArray(features) || features.length === 0) return null;
  return addressOf(features[0].properties ?? {});
}

// The Helsinki metropolitan area (Espoo, Helsinki, Vantaa and around), where the club meets.
// Without it the service ranks the whole world: "Oodi" first finds a village in Botswana.
const HELSINKI_REGION = { west: 24.5, south: 60.05, east: 25.35, north: 60.45 };
const HELSINKI_CENTRE = { latitude: 60.17, longitude: 24.94 };

/** Fewer letters than this match too much to be useful, and only load the service. */
export const MIN_SEARCH_LENGTH = 3;

const MAX_SUGGESTIONS = 6;

/** Places matching `query` around Helsinki, best first; none for a query that is too short. */
export async function searchTheMap(
  query: string,
  { fetchImpl = fetch, signal }: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {},
): Promise<MapSuggestion[]> {
  const text = query.trim();
  if (text.length < MIN_SEARCH_LENGTH) return [];
  return suggestionsFrom({ features: await askTheSearch(text, { fetchImpl, signal }) }).slice(0, MAX_SUGGESTIONS);
}

/**
 * The point of an address typed, e.g. "Mannerheiminaukio 2, 00100 Helsinki": only for a
 * place found on that street, and with that house number when one is typed. Anything
 * looser (a city, half a word, another number) gives null, so a Place is never moved to
 * whatever the search happens to rank first.
 */
export async function pointOfAddress(
  address: string,
  { fetchImpl = fetch, signal }: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {},
): Promise<Point | null> {
  const typed = address.normalize('NFC').trim().toLowerCase();
  if (typed.length < MIN_SEARCH_LENGTH) return null;
  // A house number: digits, perhaps with a letter ("2", "14 b"); a five-digit postcode is not one.
  const number = /(?:^|[\s,])(\d{1,4}\s?[a-z]?)(?=$|[\s,])/.exec(typed)?.[1].replace(/\s/g, '');
  for (const feature of await askTheSearch(address.trim(), { fetchImpl, signal })) {
    const properties = feature.properties ?? {};
    const street = (textOf(properties.street) || (textOf(properties.type) === 'street' ? textOf(properties.name) : '')).toLowerCase();
    if (!street || !typed.includes(street)) continue;
    if (number) {
      // "c 43" on Suomenlinna is typed "C 43" or just "43".
      const found = textOf(properties.housenumber).toLowerCase().replace(/\s/g, '');
      if (!found || !(found === number || found.endsWith(number))) continue;
    }
    const point = pointOf(feature.geometry?.coordinates);
    if (point) return point;
  }
  return null;
}

/** The search service's answers for `text` around Helsinki, best first. */
async function askTheSearch(
  text: string,
  { fetchImpl, signal }: { fetchImpl: typeof fetch; signal?: AbortSignal },
): Promise<PhotonFeature[]> {
  const url = new URL(SEARCH_URL);
  url.searchParams.set('q', text);
  url.searchParams.set('lang', 'en');
  // Asks for more than are shown: the same object can come twice, under two kinds.
  url.searchParams.set('limit', String(MAX_SUGGESTIONS * 2));
  url.searchParams.set('bbox', [HELSINKI_REGION.west, HELSINKI_REGION.south, HELSINKI_REGION.east, HELSINKI_REGION.north].join(','));
  // Within the region, nearer the centre first.
  url.searchParams.set('lat', String(HELSINKI_CENTRE.latitude));
  url.searchParams.set('lon', String(HELSINKI_CENTRE.longitude));
  const response = await fetchImpl(url, { signal });
  if (!response.ok) throw new Error(`The map search answered ${response.status}.`);
  const features = ((await response.json()) as { features?: unknown })?.features;
  return Array.isArray(features) ? (features as PhotonFeature[]) : [];
}

type PhotonFeature = {
  properties?: Record<string, unknown>;
  geometry?: { coordinates?: unknown } | null;
};

function suggestionsFrom(answer: unknown): MapSuggestion[] {
  const features = (answer as { features?: unknown })?.features;
  if (!Array.isArray(features)) return [];
  const seen = new Set<string>();
  const suggestions: MapSuggestion[] = [];
  for (const feature of features as PhotonFeature[]) {
    const properties = feature.properties ?? {};
    const name = textOf(properties.name);
    const point = pointOf(feature.geometry?.coordinates);
    if (!name || !point) continue;
    const id = `${textOf(properties.osm_type)}${textOf(properties.osm_id)}` || `${name}@${point.latitude},${point.longitude}`;
    if (seen.has(id)) continue;
    seen.add(id);
    suggestions.push({ id, name, detail: detailOf(properties, name), address: addressOf(properties), point });
  }
  return suggestions;
}

/**
 * An address as people in Finland write it: street and number, then postcode and city,
 * e.g. "Kuusilahdenkuja 1, 00340 Helsinki". A place that is itself a street (steps, a
 * square) gives its name as the street; one with no street (a park) gives its district.
 * Null when nothing nearer than a city is known.
 */
function addressOf(properties: Record<string, unknown>): string | null {
  const street = textOf(properties.street) || (textOf(properties.type) === 'street' ? textOf(properties.name) : '');
  const where = street
    ? [street, textOf(properties.housenumber)].filter(Boolean).join(' ')
    : textOf(properties.district) || textOf(properties.locality);
  // A city alone ("Helsinki", say, for a point out on the water) does not say where a Place is.
  if (!where) return null;
  const town = [textOf(properties.postcode), textOf(properties.city)].filter(Boolean).join(' ');
  return [where, town].filter(Boolean).join(', ');
}

/** GeoJSON gives [longitude, latitude]: the other way round from how people say it. */
function pointOf(coordinates: unknown): Point | null {
  if (!Array.isArray(coordinates)) return null;
  const [longitude, latitude] = coordinates;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

function detailOf(properties: Record<string, unknown>, name: string): string {
  const street = [textOf(properties.street), textOf(properties.housenumber)].filter(Boolean).join(' ');
  const parts = [street, textOf(properties.district) || textOf(properties.locality), textOf(properties.city)];
  // A district named like the place itself ("Kaivopuisto" in Kaivopuisto) still says where it is,
  // but the same word twice in a row says nothing more.
  const shown: string[] = [];
  for (const part of parts) if (part && part !== shown[shown.length - 1]) shown.push(part);
  const where = shown.join(', ');
  // What kind of place it is tells apart two answers of one name: the park Kaivopuisto
  // and the district Kaivopuisto.
  const kind = kindOf(properties.osm_value);
  return [kind, where].filter(Boolean).join(' · ') || name;
}

/** OpenStreetMap's word for the kind of place, for people: "place_of_worship" → "Place of worship". */
function kindOf(value: unknown): string {
  const word = textOf(value).replace(/_/g, ' ');
  // "yes" says only that something is, say, a building, not what kind.
  if (word === '' || word === 'yes') return '';
  return word[0].toUpperCase() + word.slice(1);
}

function textOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}
