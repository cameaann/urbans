import { afterAll, describe, expect, it } from 'vitest';
import { getPlace, listPlacesForMap, listPlacesNotVisitedForAWhile } from '@/lib/place-library';
import { anonymousClient, deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

const created: string[] = [];

// Arranges a database row directly; the library cannot yet write a single Place or Past meetup.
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

type PastMeetupRow = {
  place_id: string;
  date: string;
  instagram_url?: string | null;
};

async function arrangePastMeetups(rows: PastMeetupRow[]) {
  const { error } = await serviceRoleClient().from('past_meetups').insert(rows);
  if (error) throw error;
}

// Past meetups go with their Place (on delete cascade).
afterAll(async () => {
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
});

describe('Place library, as an anonymous reader', () => {
  it('lists approved Places for the map with their point', async () => {
    const id = await arrangePlace({ name: 'Test: Kaivopuisto hill', latitude: 60.157, longitude: 24.956, status: 'approved' });

    const places = await listPlacesForMap(anonymousClient());

    expect(places).toContainEqual({ id, name: 'Test: Kaivopuisto hill', latitude: 60.157, longitude: 24.956, status: 'approved' });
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
      status: 'approved',
      point: { latitude: 60.1565, longitude: 24.955 },
      // Arranged without one, as seeded Places are.
      address: null,
      description: 'View to the sea fortress islands. Windy.',
      attributes: { indoorOutdoor: 'outdoor', rainShelter: false, seating: true, toiletOrCafe: null, transportStop: true },
      image: null,
      pastMeetups: [],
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

  it('gets a Place with its Past meetups, newest first', async () => {
    const id = await arrangePlace({ name: 'Test: Sibelius monument', latitude: 60.182, longitude: 24.913, status: 'approved' });
    await arrangePastMeetups([
      { place_id: id, date: '2025-06-14' },
      { place_id: id, date: '2026-10-12', instagram_url: 'https://www.instagram.com/p/abc123/' },
    ]);

    const place = await getPlace(anonymousClient(), id);

    expect(place?.pastMeetups).toEqual([
      { date: '2026-10-12', instagramUrl: 'https://www.instagram.com/p/abc123/' },
      { date: '2025-06-14', instagramUrl: null },
    ]);
  });

  it('lists Places not visited for a while: never visited first, then those visited longest ago', async () => {
    const recent = await arrangePlace({ name: 'Test: recently visited', latitude: 60.17, longitude: 24.93, status: 'approved' });
    const never = await arrangePlace({ name: 'Test: never visited', latitude: 60.17, longitude: 24.93, status: 'approved' });
    const old = await arrangePlace({ name: 'Test: visited long ago', latitude: 60.17, longitude: 24.93, status: 'approved' });
    const pendingPlace = await arrangePlace({ name: 'Test: pending, never visited', latitude: 60.17, longitude: 24.93, status: 'pending' });
    await arrangePastMeetups([
      { place_id: recent, date: '2026-10-12' },
      // Out of date order on purpose: the last date is the latest, not the last inserted.
      { place_id: old, date: '2024-05-20' },
      { place_id: old, date: '2023-08-01' },
    ]);
    const ours = [recent, never, old, pendingPlace];

    const places = (await listPlacesNotVisitedForAWhile(anonymousClient())).filter((p) => ours.includes(p.id));

    expect(places).toEqual([
      { id: never, name: 'Test: never visited', pastMeetupCount: 0, lastPastMeetupOn: null },
      { id: old, name: 'Test: visited long ago', pastMeetupCount: 2, lastPastMeetupOn: '2024-05-20' },
      { id: recent, name: 'Test: recently visited', pastMeetupCount: 1, lastPastMeetupOn: '2026-10-12' },
    ]);
  });
});

describe('Place library, as a signed-in person', () => {
  afterAll(() => deleteTestUsers());

  it.each([
    ['a Participant', participantClient],
    ['an Organizer', organizerClient],
  ])('reads approved Places and their Past meetups as %s, as a reader does', async (_who, signIn) => {
    const id = await arrangePlace({ name: 'Test: Hietaniemi beach', latitude: 60.172, longitude: 24.91, status: 'approved' });
    await arrangePastMeetups([{ place_id: id, date: '2026-06-14' }]);
    const client = await signIn();

    expect(await listPlacesForMap(client)).toContainEqual({ id, name: 'Test: Hietaniemi beach', latitude: 60.172, longitude: 24.91, status: 'approved' });
    expect(await getPlace(client, id)).toMatchObject({ id, pastMeetups: [{ date: '2026-06-14', instagramUrl: null }] });
  });
});
