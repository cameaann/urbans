import { afterAll, describe, expect, it } from 'vitest';
import { getPlace, listPlacesForMap } from '@/lib/place-library';
import { serviceRoleClient, anonymousClient } from './local-supabase';

const created: string[] = [];

// Arranges a database row directly; the library has no writes yet.
type PlaceRow = {
  name: string;
  latitude: number;
  longitude: number;
  status: 'pending' | 'approved';
  description?: string | null;
  indoor_outdoor?: 'indoor' | 'outdoor' | null;
  rain_shelter?: boolean | null;
  seating?: boolean | null;
  toilet_or_cafe?: boolean | null;
  transport_stop?: boolean | null;
};

async function arrangePlace(place: PlaceRow) {
  const { data, error } = await serviceRoleClient().from('places').insert(place).select('id').single();
  if (error) throw error;
  created.push(data.id);
  return data.id as string;
}

afterAll(async () => {
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
});

describe('Place library, as an anonymous reader', () => {
  it('lists approved Places for the map with their point', async () => {
    const id = await arrangePlace({ name: 'Test: Kaivopuisto hill', latitude: 60.157, longitude: 24.956, status: 'approved' });

    const places = await listPlacesForMap(anonymousClient());

    expect(places).toContainEqual({ id, name: 'Test: Kaivopuisto hill', latitude: 60.157, longitude: 24.956 });
  });

  it('does not list a pending Place on the map', async () => {
    const id = await arrangePlace({ name: 'Test: pending pier', latitude: 60.16, longitude: 24.96, status: 'pending' });

    const places = await listPlacesForMap(anonymousClient());

    expect(places.map((p) => p.id)).not.toContain(id);
  });

  it('gets one approved Place by its id', async () => {
    const id = await arrangePlace({ name: 'Test: Esplanadi bandstand', latitude: 60.167, longitude: 24.948, status: 'approved' });

    const place = await getPlace(anonymousClient(), id);

    expect(place).toMatchObject({ id, name: 'Test: Esplanadi bandstand' });
  });

  it('gets a Place with its description and five attributes, keeping "not known yet" as null', async () => {
    const id = await arrangePlace({
      name: 'Test: Kaivopuisto shore',
      latitude: 60.1565,
      longitude: 24.955,
      status: 'approved',
      description: 'View to the sea fortress islands. Windy.',
      indoor_outdoor: 'outdoor',
      rain_shelter: false,
      seating: true,
      toilet_or_cafe: null,
      transport_stop: true,
    });

    const place = await getPlace(anonymousClient(), id);

    expect(place).toEqual({
      id,
      name: 'Test: Kaivopuisto shore',
      description: 'View to the sea fortress islands. Windy.',
      attributes: { indoorOutdoor: 'outdoor', rainShelter: false, seating: true, toiletOrCafe: null, transportStop: true },
    });
  });

  it('gets a Place with nothing known about it', async () => {
    const id = await arrangePlace({ name: 'Test: imported market hall', latitude: 60.1795, longitude: 24.951, status: 'approved' });

    const place = await getPlace(anonymousClient(), id);

    expect(place).toMatchObject({
      description: null,
      attributes: { indoorOutdoor: null, rainShelter: null, seating: null, toiletOrCafe: null, transportStop: null },
    });
  });

  it('does not get a pending Place', async () => {
    const id = await arrangePlace({ name: 'Test: pending courtyard', latitude: 60.17, longitude: 24.94, status: 'pending' });

    expect(await getPlace(anonymousClient(), id)).toBeNull();
  });

  it('gets nothing for an id that is not a Place', async () => {
    expect(await getPlace(anonymousClient(), '00000000-0000-0000-0000-000000000000')).toBeNull();
    expect(await getPlace(anonymousClient(), 'not-a-uuid')).toBeNull();
  });
});
