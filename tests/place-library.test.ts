import { afterAll, describe, expect, it } from 'vitest';
import { getPlace, listPlacesForMap } from '@/lib/place-library';
import { serviceRoleClient, anonymousClient } from './local-supabase';

const created: string[] = [];

async function arrangePlace(place: { name: string; latitude: number; longitude: number; status: 'pending' | 'approved' }) {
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

    expect(place).toEqual({ id, name: 'Test: Esplanadi bandstand' });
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
