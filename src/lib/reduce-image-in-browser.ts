import { fitInside } from '@/lib/image-size';

/**
 * The image as a JPEG of at most PLACE_IMAGE_MAX_SIDE on its longer side, turned upright,
 * reduced in the browser before it is sent: a phone photo is often larger than a request may
 * be. The server reduces it again to be sure, and keeps no metadata either way. A file the
 * browser cannot draw (some HEIC photos, say) goes as it is, and the server reduces it or says
 * why not.
 */
export async function reducedInBrowser(file: File): Promise<Blob> {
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
