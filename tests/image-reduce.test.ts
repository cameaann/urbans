import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { fitInside, PLACE_IMAGE_MAX_SIDE } from '@/lib/image-size';
import { InvalidPlaceImage, reducedImage } from '@/lib/place-image';

/** A plain image of this size, as a phone or a scanner might send it. */
function imageOf(width: number, height: number, format: 'jpeg' | 'png' = 'jpeg'): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#7aa0c4' } })
    [format]()
    .toBuffer();
}

describe('a Place image is reduced on upload', () => {
  it(`a large photo comes out ${PLACE_IMAGE_MAX_SIDE} px on its longer side, proportions kept`, async () => {
    const stored = await sharp(await reducedImage(await imageOf(4000, 3000))).metadata();

    expect(stored).toMatchObject({ format: 'jpeg', width: 1600, height: 1200 });
  });

  it('a tall sketch is limited by its height', async () => {
    const stored = await sharp(await reducedImage(await imageOf(2000, 5000))).metadata();

    expect(stored).toMatchObject({ width: 640, height: 1600 });
  });

  it('a small image is not enlarged', async () => {
    const stored = await sharp(await reducedImage(await imageOf(800, 600, 'png'))).metadata();

    expect(stored).toMatchObject({ format: 'jpeg', width: 800, height: 600 });
  });

  it("keeps none of the file's metadata, such as where a phone photo was taken", async () => {
    const withMetadata = await sharp(await imageOf(400, 300))
      .withExif({ IFD0: { Copyright: 'someone' } })
      .jpeg()
      .toBuffer();

    expect((await sharp(withMetadata).metadata()).exif).toBeDefined();
    expect((await sharp(await reducedImage(withMetadata)).metadata()).exif).toBeUndefined();
  });

  it('refuses a file that is not an image', async () => {
    await expect(reducedImage(new TextEncoder().encode('not a picture at all'))).rejects.toThrow(InvalidPlaceImage);
  });
});

describe('the size the browser reduces to before sending', () => {
  it('fits the longer side into the limit and keeps the proportions', () => {
    expect(fitInside(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitInside(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  });

  it('leaves a smaller image as it is', () => {
    expect(fitInside(1024, 768)).toEqual({ width: 1024, height: 768 });
  });
});
