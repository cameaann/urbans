import type { Point } from '@/lib/place-library';

/**
 * A link to the form that adds a Place, set to start at a spot on the map: the map's
 * "Add a Place here" opens it. Used in the browser (the map) and on the server (the form).
 */

/** The add-a-Place form, starting at `point`. Six decimals is about 10 cm. */
export function newPlacePath({ latitude, longitude }: Point): string {
  const params = new URLSearchParams({ lat: latitude.toFixed(6), lng: longitude.toFixed(6) });
  return `/places/new?${params}`;
}

/** The spot such a link carries, or null if it carries none, or one that is not on the map. */
export function pointFromLink(lat: string | undefined, lng: string | undefined): Point | null {
  if (!lat?.trim() || !lng?.trim()) return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}
