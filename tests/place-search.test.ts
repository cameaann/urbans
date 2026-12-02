import { describe, expect, it, vi } from 'vitest';
import { addressAt, pointOfAddress, searchTheMap } from '@/lib/place-search';

/** A search service answering with these features, recording what it was asked. */
function serviceAnswering(features: unknown[]) {
  const asked: URL[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request) => {
    asked.push(new URL(String(input)));
    return new Response(JSON.stringify({ type: 'FeatureCollection', features }), {
      headers: { 'content-type': 'application/json' },
    });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, asked };
}

// Shaped like real answers from the search service (Photon, ADR-0012).
const kaivopuistoPark = {
  type: 'Feature',
  properties: { osm_type: 'W', osm_id: 4253301, osm_key: 'leisure', osm_value: 'park', name: 'Kaivopuisto', district: 'Kaivopuisto', city: 'Helsinki', country: 'Finland' },
  geometry: { type: 'Point', coordinates: [24.9552603, 60.1564647] },
};
const suomenlinnaChurch = {
  type: 'Feature',
  properties: { osm_type: 'N', osm_id: 1, osm_key: 'amenity', osm_value: 'place_of_worship', name: 'Suomenlinna Church', street: 'Suomenlinna', housenumber: 'c 43', city: 'Helsinki' },
  geometry: { type: 'Point', coordinates: [24.9863722, 60.1478642] },
};

describe('searching the map for a place', () => {
  it('suggests places by name, with what and where they are, at the point the service gives', async () => {
    const { fetchImpl } = serviceAnswering([kaivopuistoPark, suomenlinnaChurch]);

    const suggestions = await searchTheMap('Kaivopu', { fetchImpl });

    expect(suggestions.map(({ name, detail, point }) => ({ name, detail, point }))).toEqual([
      { name: 'Kaivopuisto', detail: 'Park · Kaivopuisto, Helsinki', point: { latitude: 60.1564647, longitude: 24.9552603 } },
      { name: 'Suomenlinna Church', detail: 'Place of worship · Suomenlinna c 43, Helsinki', point: { latitude: 60.1478642, longitude: 24.9863722 } },
    ]);
  });

  it('suggests one OpenStreetMap object once, though the service lists it under two kinds', async () => {
    const asFountain = { ...kaivopuistoPark, properties: { ...kaivopuistoPark.properties, osm_key: 'amenity', osm_value: 'fountain' } };
    const { fetchImpl } = serviceAnswering([kaivopuistoPark, asFountain]);

    expect(await searchTheMap('Kaivopuisto', { fetchImpl })).toHaveLength(1);
  });

  it('leaves out answers with no name or no point', async () => {
    const noName = { ...suomenlinnaChurch, properties: { ...suomenlinnaChurch.properties, osm_id: 2, name: undefined } };
    const noPoint = { ...kaivopuistoPark, properties: { ...kaivopuistoPark.properties, osm_id: 3 }, geometry: null };
    const { fetchImpl } = serviceAnswering([noName, noPoint, suomenlinnaChurch]);

    expect((await searchTheMap('Suomenlinna', { fetchImpl })).map((s) => s.name)).toEqual(['Suomenlinna Church']);
  });

  it('searches only around Helsinki, where the club meets', async () => {
    const { fetchImpl, asked } = serviceAnswering([]);

    await searchTheMap('Oodi', { fetchImpl });

    const [west, south, east, north] = asked[0].searchParams.get('bbox')!.split(',').map(Number);
    expect(west < 24.94 && 24.94 < east && south < 60.17 && 60.17 < north).toBe(true);
    expect(asked[0].searchParams.get('q')).toBe('Oodi');
  });

  it('does not ask the service about fewer than three letters', async () => {
    const { fetchImpl } = serviceAnswering([kaivopuistoPark]);

    expect(await searchTheMap(' Ka ', { fetchImpl })).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('gives each place its address as people write it: street and number, postcode and city', async () => {
    const museum = {
      type: 'Feature',
      properties: {
        osm_type: 'W', osm_id: 31984997, osm_value: 'gallery', type: 'house', name: 'Didrichsen Art Museum',
        street: 'Kuusilahdenkuja', housenumber: '1', district: 'Munkkiniemi', city: 'Helsinki', postcode: '00340',
      },
      geometry: { type: 'Point', coordinates: [24.85623, 60.185276] },
    };
    const steps = {
      type: 'Feature',
      // The place is itself a street, so its name is the street.
      properties: { osm_type: 'W', osm_id: 29478214, osm_value: 'steps', type: 'street', name: 'Tuomiokirkon portaat', district: 'Kruununhaka', city: 'Helsinki', postcode: '00170' },
      geometry: { type: 'Point', coordinates: [24.9522, 60.17] },
    };
    const { fetchImpl } = serviceAnswering([museum, kaivopuistoPark, steps]);

    expect((await searchTheMap('anything', { fetchImpl })).map((s) => s.address)).toEqual([
      'Kuusilahdenkuja 1, 00340 Helsinki',
      // A park has no street: its district says where it is.
      'Kaivopuisto, Helsinki',
      'Tuomiokirkon portaat, 00170 Helsinki',
    ]);
  });

  it('fails when the service fails, so the field can say so', async () => {
    const fetchImpl = (async () => new Response('busy', { status: 503 })) as typeof fetch;

    await expect(searchTheMap('Kaivopuisto', { fetchImpl })).rejects.toThrow();
  });
});

describe('finding the address at a point on the map', () => {
  it('gives the address of what stands there, asking the service about that point', async () => {
    const { fetchImpl, asked } = serviceAnswering([
      {
        type: 'Feature',
        properties: { osm_type: 'W', osm_id: 31984997, name: 'Didrichsen Art Museum', street: 'Kuusilahdenkuja', housenumber: '1', city: 'Helsinki', postcode: '00340' },
        geometry: { type: 'Point', coordinates: [24.85623, 60.185276] },
      },
    ]);

    expect(await addressAt({ latitude: 60.18527, longitude: 24.85621 }, { fetchImpl })).toBe('Kuusilahdenkuja 1, 00340 Helsinki');
    expect(asked[0].pathname).toBe('/reverse');
    expect(asked[0].searchParams.get('lat')).toBe('60.18527');
    expect(asked[0].searchParams.get('lon')).toBe('24.85621');
  });

  it('gives no address where the service knows of none, such as out at sea', async () => {
    const { fetchImpl } = serviceAnswering([]);

    expect(await addressAt({ latitude: 60.1, longitude: 24.9 }, { fetchImpl })).toBeNull();
  });
});

describe('finding the point of an address typed', () => {
  const kiasma = {
    type: 'Feature',
    properties: { osm_type: 'W', osm_id: 10, name: 'Kiasma', street: 'Mannerheiminaukio', housenumber: '2', postcode: '00100', city: 'Helsinki' },
    geometry: { type: 'Point', coordinates: [24.9367, 60.1720] },
  };
  const helsinki = {
    type: 'Feature',
    properties: { osm_type: 'R', osm_id: 20, name: 'Helsinki', type: 'city', city: 'Helsinki' },
    geometry: { type: 'Point', coordinates: [24.9384, 60.1699] },
  };
  const simonkatu = {
    type: 'Feature',
    properties: { osm_type: 'W', osm_id: 30, name: 'Simonkatu', type: 'street', postcode: '00100', city: 'Helsinki' },
    geometry: { type: 'Point', coordinates: [24.935, 60.1690] },
  };

  it('gives the point of a result with the same street and house number', async () => {
    const { fetchImpl } = serviceAnswering([helsinki, kiasma]);

    expect(await pointOfAddress('Mannerheiminaukio 2, 00100 Helsinki', { fetchImpl })).toEqual({ latitude: 60.172, longitude: 24.9367 });
  });

  it('gives no point for text that is not an address, such as a city or half a word', async () => {
    const { fetchImpl } = serviceAnswering([helsinki]);

    expect(await pointOfAddress('Helsinki', { fetchImpl })).toBeNull();
    expect(await pointOfAddress('Manner', { fetchImpl: serviceAnswering([kiasma]).fetchImpl })).toBeNull();
  });

  it('gives no point when the house number typed is not the one found', async () => {
    const { fetchImpl } = serviceAnswering([kiasma]);

    expect(await pointOfAddress('Mannerheiminaukio 14, Helsinki', { fetchImpl })).toBeNull();
  });

  it('gives the point of a street when only the street is typed', async () => {
    const { fetchImpl } = serviceAnswering([simonkatu]);

    expect(await pointOfAddress('Simonkatu, Helsinki', { fetchImpl })).toEqual({ latitude: 60.169, longitude: 24.935 });
  });

  it('finds no address at a point with nothing but a city around, such as out on the water', async () => {
    const { fetchImpl } = serviceAnswering([helsinki]);

    expect(await addressAt({ latitude: 60.15, longitude: 24.9 }, { fetchImpl })).toBeNull();
  });
});
