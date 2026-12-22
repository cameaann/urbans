'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { PlaceImageSlot } from '@/components/place-card';
import { fitInside, PLACE_IMAGE_MAX_UPLOAD_BYTES, TOO_LARGE } from '@/lib/image-size';
import type { PlaceImage } from '@/lib/place-library';
import type { PlaceImageFormResult } from '../../image-actions';

type ImageAction = (previous: PlaceImageFormResult, formData: FormData) => Promise<PlaceImageFormResult>;

/**
 * Adding or replacing the Place image: the file, its author's name, and the confirmation
 * "I made this, or its author agreed to it being shown here" (ADR-0008). With an image
 * already there, it can be removed too, for example when its author asks.
 */
export function PlaceImageForm({
  placeName,
  image,
  setAction,
  removeAction,
  cancelHref,
}: {
  placeName: string;
  image: PlaceImage | null;
  setAction: ImageAction;
  removeAction: ImageAction;
  cancelHref: string;
}) {
  // The browser reduces the image before sending it: a phone photo is often larger than a
  // request may be. The server reduces it again to be sure, and keeps no metadata either way.
  const [result, formAction, pending] = useActionState(async (previous: PlaceImageFormResult, formData: FormData) => {
    const file = formData.get('image');
    if (file instanceof File && file.size > 0) {
      const reduced = await reducedInBrowser(file);
      // A request over Vercel's limit would be cut off before the server could say why.
      if (reduced.size > PLACE_IMAGE_MAX_UPLOAD_BYTES) {
        return { error: TOO_LARGE, typedAuthor: String(formData.get('author') ?? '') };
      }
      formData.set('image', reduced);
    }
    return setAction(previous, formData);
  }, { error: null });
  const [removeResult, removeFormAction, removing] = useActionState(removeAction, { error: null });
  const error = result.error ?? removeResult.error;

  return (
    <div className="card-block place-image-form">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <PlaceImageSlot image={image} placeName={placeName} />
      <form action={formAction} className="place-image-form">
        <label htmlFor="place-image-file">{image ? 'New image' : 'Image'}</label>
        <input id="place-image-file" name="image" type="file" accept="image/jpeg,image/png,image/webp" required />
        <p className="form-hint">A photo or a sketch of the Place.</p>
        <label htmlFor="place-image-author">Author</label>
        <input
          id="place-image-author"
          name="author"
          required
          autoComplete="off"
          placeholder="Who made it, as it will show: by …"
          defaultValue={result.typedAuthor ?? ''}
        />
        <label className="consent">
          <input type="checkbox" name="consent" value="yes" required />
          <span>I made this, or its author agreed to it being shown here.</span>
        </label>
        <div className="form-actions">
          <Link href={cancelHref} className="secondary-button">
            Cancel
          </Link>
          <button type="submit" disabled={pending || removing}>
            {pending ? 'Saving…' : image ? 'Replace the image' : 'Add the image'}
          </button>
        </div>
      </form>
      {image && (
        <form action={removeFormAction} className="form-actions">
          <button type="submit" className="secondary-button" disabled={pending || removing}>
            {removing ? 'Removing…' : 'Remove the image'}
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * The image as a JPEG of at most PLACE_IMAGE_MAX_SIDE on its longer side, turned upright.
 * A file the browser cannot draw (some HEIC photos, say) goes as it is, and the server
 * reduces it or says why not.
 */
async function reducedInBrowser(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = fitInside(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    // A transparent PNG gets a white background, as on the server.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}
