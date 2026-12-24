import { describe, expect, it, vi } from 'vitest';
import { addressAt, pointOfAddress, searchTheMap } from '@/lib/place-search';

/** A search service answering with these features, recording what it was asked. */
function serviceAnswering(features: unknown[]) {
  const asked: URL[] = [];
  const keys: (string | null)[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    asked.push(new URL(String(input)));
    keys.push(new Headers(init?.headers).get('digitransit-subscription-key'));
    return new Response(JSON.stringify({ type: 'FeatureCollection', features }), {
      headers: { 'content-type': 'application/json' },
    });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, asked, keys };
}

const key = 'a-key';

// Shaped as Digitransit documents its answers (ADR-0014).
const kaivopuistoPark = {
  type: 'Feature',
  properties: { gid: 'openstreetmap:venue:way:4253301', layer: 'venue', source: 'openstreetmap', name: 'Kaivopuisto', neighbourhood: 'Kaivopuisto', localadmin: 'Helsinki', locality: 'Helsinki' },
  geometry: { type: 'Point', coordinates: [24.9552603, 60.1564647] },
};
const suomenlinnaChurch = {
  type: 'Feature',
  properties: { gid: 'openstreetmap:venue:node:1', layer: 'venue', source: 'openstreetmap', name: 'Suomenlinna Church', street: 'Suomenlinna', housenumber: 'C 43', localadmin: 'Helsinki' },
  geometry: { type: 'Point', coordinates: [24.9863722, 60.1478642] },
};

describe('searching the map for a place', () => {
  it('suggests places by name, with what and where they are, at the point the service gives', async () => {
    const { fetchImpl } = serviceAnswering([kaivopuistoPark, suomenlinnaChurch]);

    const suggestions = await searchTheMap('Kaivopu', { key, fetchImpl });

    expect(suggestions.map(({ name, detail, point }) => ({ name, detail, point }))).toEqual([
      { name: 'Kaivopuisto', detail: 'Kaivopuisto, Helsinki', point: { latitude: 60.1564647, longitude: 24.9552603 } },
      { name: 'Suomenlinna Church', detail: 'Suomenlinna C 43, Helsinki', point: { latitude: 60.1478642, longitude: 24.9863722 } },
    ]);
  });

  it('suggests a place once, though two sources of the service list it', async () => {
    const inRegister = { ...kaivopuistoPark, properties: { ...kaivopuistoPark.properties, gid: 'nlsfi:venue:1', source: 'nlsfi' } };
    const { fetchImpl } = serviceAnswering([kaivopuistoPark, inRegister]);

    expect(await searchTheMap('Kaivopuisto', { key, fetchImpl })).toHaveLength(1);
  });

  it('tells a neighbourhood from the place it is named after', async () => {
    const neighbourhood = { ...kaivopuistoPark, properties: { ...kaivopuistoPark.properties, gid: 'nlsfi:neighbourhood:1', layer: 'neighbourhood' } };
    const { fetchImpl } = serviceAnswering([kaivopuistoPark, neighbourhood]);

    expect((await searchTheMap('Kaivopuisto', { key, fetchImpl })).map((s) => s.detail)).toEqual([
      'Kaivopuisto, Helsinki',
      'Neighbourhood · Kaivopuisto, Helsinki',
    ]);
  });

  it('leaves out answers with no name or no point', async () => {
    const noName = { ...suomenlinnaChurch, properties: { ...suomenlinnaChurch.properties, gid: '2', name: undefined } };
    const noPoint = { ...kaivopuistoPark, properties: { ...kaivopuistoPark.properties, gid: '3' }, geometry: null };
    const { fetchImpl } = serviceAnswering([noName, noPoint, suomenlinnaChurch]);

    expect((await searchTheMap('Suomenlinna', { key, fetchImpl })).map((s) => s.name)).toEqual(['Suomenlinna Church']);
  });

  it('searches only around Helsinki, where the club meets', async () => {
    const { fetchImpl, asked, keys } = serviceAnswering([]);

    await searchTheMap('Oodi', { key, fetchImpl });

    const of = (name: string) => Number(asked[0].searchParams.get(name));
    expect(of('boundary.rect.min_lon') < 24.94 && 24.94 < of('boundary.rect.max_lon')).toBe(true);
    expect(of('boundary.rect.min_lat') < 60.17 && 60.17 < of('boundary.rect.max_lat')).toBe(true);
    expect(asked[0].pathname).toBe('/geocoding/v1/autocomplete');
    expect(asked[0].searchParams.get('text')).toBe('Oodi');
    // The key goes in the header only, never in the address.
    expect(new Set(keys)).toEqual(new Set([key]));
    expect(String(asked[0])).not.toContain(key);
  });

  it('asks for house numbers only when a number is typed, so they do not fill the list', async () => {
    const { fetchImpl, asked } = serviceAnswering([]);

    await searchTheMap('Suomenlinna', { key, fetchImpl });
    await searchTheMap('Mannerheimintie 14', { key, fetchImpl });

    expect(asked.filter((url) => url.pathname.endsWith('autocomplete')).map((url) => url.searchParams.get('layers')!.split(',').includes('address'))).toEqual([false, true]);
  });

  it('asks the full search when there are no suggestions, and keeps only its confident answers', async () => {
    const asked: string[] = [];
    const withConfidence = (feature: typeof suomenlinnaChurch | typeof kaivopuistoPark, confidence: number) => ({ ...feature, properties: { ...feature.properties, confidence } });
    const fetchImpl = (async (input: URL) => {
      asked.push(input.pathname.split('/').at(-1)!);
      return Response.json({ features: asked.length === 1 ? [] : [withConfidence(suomenlinnaChurch, 1), withConfidence(kaivopuistoPark, 0.88)] });
    }) as typeof fetch;

    expect((await searchTheMap('Suomenlinna Church', { key, fetchImpl })).map((s) => s.name)).toEqual(['Suomenlinna Church']);
    expect(asked).toEqual(['autocomplete', 'search']);
  });

  it('does not ask the service about fewer than three letters', async () => {
    const { fetchImpl } = serviceAnswering([kaivopuistoPark]);

    expect(await searchTheMap(' Ka ', { key, fetchImpl })).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('gives each place its address as people write it: street and number, postcode and city', async () => {
    const museum = {
      type: 'Feature',
      // The postcode as a number, as the service documents it: its zeros have to come back.
      properties: { gid: 'a', layer: 'venue', name: 'Didrichsen Art Museum', street: 'Kuusilahdenkuja', housenumber: '1', neighbourhood: 'Munkkiniemi', localadmin: 'Helsinki', postalcode: 340 },
      geometry: { type: 'Point', coordinates: [24.85623, 60.185276] },
    };
    const steps = {
      type: 'Feature',
      // The place is itself a street, so its name is the street.
      properties: { gid: 'b', layer: 'street', name: 'Tuomiokirkon portaat', neighbourhood: 'Kruununhaka', localadmin: 'Helsinki', postalcode: '00170' },
      geometry: { type: 'Point', coordinates: [24.9522, 60.17] },
    };
    const { fetchImpl } = serviceAnswering([museum, kaivopuistoPark, steps]);

    expect((await searchTheMap('anything', { key, fetchImpl })).map((s) => s.address)).toEqual([
      'Kuusilahdenkuja 1, 00340 Helsinki',
      // A park has no street: its neighbourhood says where it is.
      'Kaivopuisto, Helsinki',
      'Tuomiokirkon portaat, 00170 Helsinki',
    ]);
  });

  it('fails when the service fails, so the field can say so', async () => {
    const fetchImpl = (async () => new Response('busy', { status: 503 })) as typeof fetch;

    await expect(searchTheMap('Kaivopuisto', { key, fetchImpl })).rejects.toThrow();
  });
});

describe('finding the address at a point on the map', () => {
  it('gives the address of what stands there, asking the service about that point', async () => {
    const { fetchImpl, asked } = serviceAnswering([
      {
        type: 'Feature',
        properties: { layer: 'address', name: 'Kuusilahdenkuja 1', localadmin: 'Helsinki', postalcode: '00340' },
        geometry: { type: 'Point', coordinates: [24.85623, 60.185276] },
      },
    ]);

    expect(await addressAt({ latitude: 60.18527, longitude: 24.85621 }, { key, fetchImpl })).toBe('Kuusilahdenkuja 1, 00340 Helsinki');
    expect(asked[0].pathname).toBe('/geocoding/v1/reverse');
    expect(asked[0].searchParams.get('point.lat')).toBe('60.18527');
    expect(asked[0].searchParams.get('point.lon')).toBe('24.85621');
  });

  it('gives no address where the service knows of none, such as out at sea', async () => {
    const { fetchImpl } = serviceAnswering([]);

    expect(await addressAt({ latitude: 60.1, longitude: 24.9 }, { key, fetchImpl })).toBeNull();
  });
});

describe('finding the point of an address typed', () => {
  const kiasma = {
    type: 'Feature',
    properties: { layer: 'address', name: 'Mannerheiminaukio 2', street: 'Mannerheiminaukio', housenumber: '2', postalcode: '00100', localadmin: 'Helsinki' },
    geometry: { type: 'Point', coordinates: [24.9367, 60.1720] },
  };
  const helsinki = {
    type: 'Feature',
    properties: { layer: 'localadmin', name: 'Helsinki', localadmin: 'Helsinki' },
    geometry: { type: 'Point', coordinates: [24.9384, 60.1699] },
  };
  const simonkatu = {
    type: 'Feature',
    properties: { layer: 'street', name: 'Simonkatu', postalcode: '00100', localadmin: 'Helsinki' },
    geometry: { type: 'Point', coordinates: [24.935, 60.1690] },
  };

  it('gives the point of a result with the same street and house number', async () => {
    const { fetchImpl } = serviceAnswering([helsinki, kiasma]);

    expect(await pointOfAddress('Mannerheiminaukio 2, 00100 Helsinki', { key, fetchImpl })).toEqual({ latitude: 60.172, longitude: 24.9367 });
  });

  it('gives no point for text that is not an address, such as a city or half a word', async () => {
    const { fetchImpl } = serviceAnswering([helsinki]);

    expect(await pointOfAddress('Helsinki', { key, fetchImpl })).toBeNull();
    expect(await pointOfAddress('Manner', { key, fetchImpl: serviceAnswering([kiasma]).fetchImpl })).toBeNull();
  });

  it('gives no point when the house number typed is not the one found', async () => {
    const { fetchImpl } = serviceAnswering([kiasma]);

    expect(await pointOfAddress('Mannerheiminaukio 14, Helsinki', { key, fetchImpl })).toBeNull();
  });

  it('gives the point of a street when only the street is typed', async () => {
    const { fetchImpl } = serviceAnswering([simonkatu]);

    expect(await pointOfAddress('Simonkatu, Helsinki', { key, fetchImpl })).toEqual({ latitude: 60.169, longitude: 24.935 });
  });

  it('finds no address at a point with nothing but a city around, such as out on the water', async () => {
    const { fetchImpl } = serviceAnswering([helsinki]);

    expect(await addressAt({ latitude: 60.15, longitude: 24.9 }, { key, fetchImpl })).toBeNull();
  });
});
