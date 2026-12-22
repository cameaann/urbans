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

/**
 * The largest file the server takes. The browser reduces an image before sending it and does
 * not send anything larger, so a request stays under Vercel's 4.5 MB limit.
 */
export const PLACE_IMAGE_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** What someone is told about a file over PLACE_IMAGE_MAX_UPLOAD_BYTES. */
export const TOO_LARGE = 'This file is too large. Choose an image under 4 MB.';
