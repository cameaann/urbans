/**
 * The size of a stored Place image (issue #11). Shared by the server, which reduces every image
 * it stores, and the browser, which reduces it before sending so a phone photo fits in a request.
 */

/** The longer side of a stored Place image, in pixels: sharp on a phone, light enough to load fast. */
export const PLACE_IMAGE_MAX_SIDE = 1600;

/** A width and height that fit inside a square of `max`, keeping the proportions; a smaller size stays as it is. */
export function fitInside(width: number, height: number, max: number = PLACE_IMAGE_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
