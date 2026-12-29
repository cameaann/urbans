import { PLACE_IMAGE_MAX_UPLOAD_BYTES, TOO_LARGE } from '@/lib/image-size';
import { reducedInBrowser } from '@/lib/reduce-image-in-browser';

/**
 * Makes the image chosen in a Place form small enough to send, in the browser, before the form
 * goes. Returns why it cannot be sent, or null when the form is ready (with no image chosen too).
 */
export async function reduceFormImage(formData: FormData): Promise<string | null> {
  const file = formData.get('image');
  if (file instanceof File && file.size > 0) {
    const reduced = await reducedInBrowser(file);
    // A request over Vercel's limit would be cut off before the server could say why.
    if (reduced.size > PLACE_IMAGE_MAX_UPLOAD_BYTES) return TOO_LARGE;
    formData.set('image', reduced);
  } else {
    // No file chosen: the browser would still send an empty one.
    formData.delete('image');
  }
  return null;
}
