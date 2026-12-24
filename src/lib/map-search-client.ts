import type { Point } from '@/lib/place-library';
import type { MapSuggestion } from '@/lib/place-search';

/**
 * The map search as the browser asks for it: through our own `/map-search` route, which
 * holds the key of the search service (ADR-0014). Each call fails when the search fails.
 */

type Options = { signal?: AbortSignal };

/** Places matching `query` around Helsinki, best first. */
export function searchTheMap(query: string, options?: Options): Promise<MapSuggestion[]> {
  return ask({ q: query }, options);
}

/** The address nearest to `point`, or null where there is none nearby. */
export function addressAt(point: Point, options?: Options): Promise<string | null> {
  return ask({ lat: String(point.latitude), lon: String(point.longitude) }, options);
}

/** The point of an address typed, or null when no place has exactly that address. */
export function pointOfAddress(address: string, options?: Options): Promise<Point | null> {
  return ask({ address }, options);
}

async function ask<T>(params: Record<string, string>, { signal }: Options = {}): Promise<T> {
  const response = await fetch(`/map-search?${new URLSearchParams(params)}`, { signal });
  if (!response.ok) throw new Error(`The map search answered ${response.status}.`);
  return ((await response.json()) as { answer: T }).answer;
}
