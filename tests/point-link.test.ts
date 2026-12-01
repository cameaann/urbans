import { describe, expect, it } from 'vitest';
import { newPlacePath, pointFromLink } from '@/lib/point-link';

describe('a link to add a Place at a spot', () => {
  it('carries the spot to the form', () => {
    const path = new URL(newPlacePath({ latitude: 60.1564647, longitude: 24.9552603 }), 'http://app.test');

    expect(path.pathname).toBe('/places/new');
    expect(pointFromLink(path.searchParams.get('lat') ?? undefined, path.searchParams.get('lng') ?? undefined)).toEqual({
      latitude: 60.156465,
      longitude: 24.95526,
    });
  });

  it('gives no spot for a link without one, or with one that is not on the map', () => {
    expect(pointFromLink(undefined, undefined)).toBeNull();
    expect(pointFromLink('60.17', undefined)).toBeNull();
    expect(pointFromLink('abc', '24.94')).toBeNull();
    expect(pointFromLink('', '24.94')).toBeNull();
    expect(pointFromLink('95', '24.94')).toBeNull();
    expect(pointFromLink('60.17', '200')).toBeNull();
  });
});
