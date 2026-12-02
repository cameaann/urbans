import { afterAll, describe, expect, it } from 'vitest';
import {
  addPlace,
  changesFrom,
  DuplicatePlace,
  getPlace,
  listPlacesForMap,
  updatePlace,
  WriteRefused,
  type PlaceAttributes,
} from '@/lib/place-library';
import { anonymousClient, deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

const created: string[] = [];

afterAll(async () => {
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
  await deleteTestUsers();
});

describe('an Organizer adds a Place', () => {
  it('applies at once: the new Place is on the public map', async () => {
    const organizer = await organizerClient();

    const result = await addPlace(organizer, { name: 'Test: Tervasaari', latitude: 60.1745, longitude: 24.9655, address: 'Testikatu 1, 00100 Helsinki' });
    created.push(result.placeId);

    expect(result.outcome).toBe('applied');
    expect(await listPlacesForMap(anonymousClient())).toContainEqual({
      id: result.placeId,
      name: 'Test: Tervasaari',
      latitude: 60.1745,
      longitude: 24.9655,
    });
  });

  it('with only a name, an address and a point: every attribute and the description are "not known yet"', async () => {
    const { placeId } = await addPlace(await organizerClient(), {
      name: 'Test: Lapinlahti',
      latitude: 60.166,
      longitude: 24.91,
      address: '  Lapinlahdenpolku   8, 00180 Helsinki ',
    });
    created.push(placeId);

    expect(await getPlace(anonymousClient(), placeId)).toMatchObject({
      name: 'Test: Lapinlahti',
      address: 'Lapinlahdenpolku 8, 00180 Helsinki',
      description: null,
      attributes: { indoorOutdoor: null, rainShelter: null, seating: null, toiletOrCafe: null, transportStop: null },
    });
  });

  it('is refused without an address', async () => {
    await expect(
      addPlace(await organizerClient(), { name: 'Test: nowhere in particular', latitude: 60.17, longitude: 24.94, address: '  ' }),
    ).rejects.toThrow('A Place needs an address.');
  });

  it('without showing readers who added it: who the Organizers are is not public', async () => {
    const { placeId } = await addPlace(await organizerClient(), { name: 'Test: Hernesaari', latitude: 60.15, longitude: 24.92, address: 'Testikatu 1, 00100 Helsinki' });
    created.push(placeId);

    for (const reader of [anonymousClient(), await participantClient()]) {
      const { error } = await reader.from('places').select('created_by').eq('id', placeId);
      expect(error?.code).toBe('42501');
    }
  });

  it('is refused when that Place is already on the map: same name, ignoring capitals and spaces, close by', async () => {
    const organizer = await organizerClient();
    const first = await addPlace(organizer, { name: 'Test: Didrichsen museum', latitude: 60.18527, longitude: 24.85623, address: 'Testikatu 1, 00100 Helsinki' });
    created.push(first.placeId);

    // About 50 m away: the same museum, picked a little differently on the map.
    const again = addPlace(organizer, { name: ' test:  DIDRICHSEN museum', latitude: 60.1857, longitude: 24.8562, address: 'Testikatu 1, 00100 Helsinki' });

    await expect(again).rejects.toThrow(DuplicatePlace);
    await expect(again).rejects.toMatchObject({ existing: { id: first.placeId, name: 'Test: Didrichsen museum' } });
    const { data } = await serviceRoleClient().from('places').select('id').ilike('name', 'test: didrichsen museum');
    expect(data).toHaveLength(1);
  });

  it('is not refused for the same name far away, or another name at the same spot', async () => {
    const organizer = await organizerClient();
    const kiosk = await addPlace(organizer, { name: 'Test: harbour kiosk', latitude: 60.1675, longitude: 24.9525, address: 'Testikatu 1, 00100 Helsinki' });
    // About 2 km away: another kiosk with the same sign.
    const otherKiosk = await addPlace(organizer, { name: 'Test: harbour kiosk', latitude: 60.1595, longitude: 24.9200, address: 'Testikatu 1, 00100 Helsinki' });
    // A café at the kiosk: the same spot, but a different Place.
    const cafe = await addPlace(organizer, { name: 'Test: harbour kiosk café', latitude: 60.1675, longitude: 24.9525, address: 'Testikatu 1, 00100 Helsinki' });
    created.push(kiosk.placeId, otherKiosk.placeId, cafe.placeId);

    expect(new Set([kiosk.placeId, otherKiosk.placeId, cafe.placeId]).size).toBe(3);
  });

  it('with its name tidied: no spaces around it, single spaces inside', async () => {
    const { placeId } = await addPlace(await organizerClient(), { name: '  Test:   Suomenlinna dock ', latitude: 60.147, longitude: 24.985, address: 'Testikatu 1, 00100 Helsinki' });
    created.push(placeId);

    expect((await getPlace(anonymousClient(), placeId))?.name).toBe('Test: Suomenlinna dock');
  });

  it('is refused without a name', async () => {
    await expect(addPlace(await organizerClient(), { name: '   ', latitude: 60.17, longitude: 24.94, address: 'Testikatu 1, 00100 Helsinki' })).rejects.toThrow(
      'A Place needs a name.',
    );
  });

  it('is refused without a real point', async () => {
    await expect(addPlace(await organizerClient(), { name: 'Test: nowhere', latitude: NaN, longitude: 24.94, address: 'Testikatu 1, 00100 Helsinki' })).rejects.toThrow(
      'Pick the point on the map.',
    );
  });
});

/** The attributes arrangeKnownPlace gives its Place. */
const KALLIO_LIBRARY_ATTRIBUTES = {
  indoorOutdoor: 'indoor',
  rainShelter: true,
  seating: false,
  toiletOrCafe: true,
  transportStop: null,
} as const satisfies PlaceAttributes;

/** An approved Place with some attributes known, arranged directly in the database. */
async function arrangeKnownPlace() {
  const { data, error } = await serviceRoleClient()
    .from('places')
    .insert({
      name: 'Test: Kallio library',
      latitude: 60.184,
      longitude: 24.95,
      status: 'approved',
      description: 'Big windows.',
      indoor_outdoor: 'indoor',
      rain_shelter: true,
      seating: false,
      toilet_or_cafe: true,
      transport_stop: null,
    })
    .select('id')
    .single();
  if (error) throw error;
  created.push(data.id);
  return data.id as string;
}

describe('an Organizer edits a Place', () => {
  it('sets one attribute and leaves the others as they were', async () => {
    const id = await arrangeKnownPlace();

    const result = await updatePlace(await organizerClient(), id, { seating: true });

    expect(result.outcome).toBe('applied');
    expect(await getPlace(anonymousClient(), id)).toMatchObject({
      name: 'Test: Kallio library',
      description: 'Big windows.',
      attributes: { indoorOutdoor: 'indoor', rainShelter: true, seating: true, toiletOrCafe: true, transportStop: null },
    });
  });

  it('sets attributes back to "not known yet"', async () => {
    const id = await arrangeKnownPlace();

    await updatePlace(await organizerClient(), id, { indoorOutdoor: null, rainShelter: null });

    expect((await getPlace(anonymousClient(), id))?.attributes).toEqual({
      indoorOutdoor: null,
      rainShelter: null,
      seating: false,
      toiletOrCafe: true,
      transportStop: null,
    });
  });

  it('changes the name, the point, the address and the description, and the map shows the new point at once', async () => {
    const id = await arrangeKnownPlace();

    await updatePlace(await organizerClient(), id, {
      name: ' Test:  Oodi library ',
      latitude: 60.1738,
      longitude: 24.9381,
      description: '  Sketch from the third floor.  ',
      address: ' Töölönlahdenkatu 4, 00100 Helsinki',
    });

    expect(await getPlace(anonymousClient(), id)).toMatchObject({
      name: 'Test: Oodi library',
      description: 'Sketch from the third floor.',
      address: 'Töölönlahdenkatu 4, 00100 Helsinki',
      attributes: { indoorOutdoor: 'indoor', rainShelter: true, seating: false, toiletOrCafe: true },
    });
    expect(await listPlacesForMap(anonymousClient())).toContainEqual({
      id,
      name: 'Test: Oodi library',
      latitude: 60.1738,
      longitude: 24.9381,
    });
  });

  it('from a form, changes only what the form changed, so a newer edit by someone else stays', async () => {
    const id = await arrangeKnownPlace();
    const openedWith = { name: 'Test: Kallio library', description: 'Big windows.', address: null, latitude: 60.184, longitude: 24.95, attributes: KALLIO_LIBRARY_ATTRIBUTES };
    // Another Organizer saves a new description while the first one still has the form open.
    await updatePlace(await organizerClient(), id, { description: 'Quiet on weekday mornings.' });

    await updatePlace(await organizerClient(), id, changesFrom(openedWith, { ...openedWith, name: 'Test: Kallio main library' }));

    expect(await getPlace(anonymousClient(), id)).toMatchObject({
      name: 'Test: Kallio main library',
      description: 'Quiet on weekday mornings.',
    });
  });

  it('from a form, counts only real changes: spaces around a name or an emptied-out description are not one', () => {
    const openedWith = { name: 'Test: Kallio library', description: null, address: 'Helsinginkatu 24, 00530 Helsinki', latitude: 60.184, longitude: 24.95, attributes: KALLIO_LIBRARY_ATTRIBUTES };

    expect(changesFrom(openedWith, { ...openedWith, name: '  Test:  Kallio library ', description: '  ', address: 'Helsinginkatu  24, 00530 Helsinki ' })).toEqual({});
    // A point is one thing: if it moved at all, both coordinates go, so they stay a pair.
    expect(changesFrom(openedWith, { ...openedWith, latitude: 60.185 })).toEqual({ latitude: 60.185, longitude: 24.95 });
    expect(changesFrom(openedWith, { ...openedWith, address: 'Helsinginkatu 22, 00530 Helsinki' })).toEqual({ address: 'Helsinginkatu 22, 00530 Helsinki' });
    // Of the five attributes, only those changed are sent.
    expect(
      changesFrom(openedWith, {
        ...openedWith,
        attributes: { ...KALLIO_LIBRARY_ATTRIBUTES, seating: true, transportStop: false, indoorOutdoor: null },
      }),
    ).toEqual({ seating: true, transportStop: false, indoorOutdoor: null });
  });

  it('is refused when a new name or point makes it a second copy of a Place on the map', async () => {
    const organizer = await organizerClient();
    await arrangeKnownPlace(); // "Test: Kallio library" at 60.184, 24.95
    const nearby = await addPlace(organizer, { name: 'Test: Kallio church', latitude: 60.1843, longitude: 24.9497, address: 'Testikatu 1, 00100 Helsinki' });
    const farAway = await addPlace(organizer, { name: 'Test: Kallio library', latitude: 60.2, longitude: 25.03, address: 'Testikatu 1, 00100 Helsinki' });
    created.push(nearby.placeId, farAway.placeId);

    await expect(updatePlace(organizer, nearby.placeId, { name: 'Test: Kallio Library' })).rejects.toThrow(DuplicatePlace);
    await expect(updatePlace(organizer, farAway.placeId, { latitude: 60.1841, longitude: 24.9501 })).rejects.toMatchObject({
      existing: { name: 'Test: Kallio library' },
    });
  });

  it('clears the description when it is left empty', async () => {
    const id = await arrangeKnownPlace();

    await updatePlace(await organizerClient(), id, { description: '   ' });

    expect((await getPlace(anonymousClient(), id))?.description).toBeNull();
  });

  it('is refused for an empty name or a point off the map', async () => {
    const id = await arrangeKnownPlace();
    const organizer = await organizerClient();

    await expect(updatePlace(organizer, id, { name: '' })).rejects.toThrow('A Place needs a name.');
    await expect(updatePlace(organizer, id, { latitude: 91 })).rejects.toThrow('Pick the point on the map.');
  });
});

describe('a Participant, before submissions exist (#9)', () => {
  it('cannot add an approved Place directly', async () => {
    await expect(
      addPlace(await participantClient(), { name: 'Test: by a Participant', latitude: 60.17, longitude: 24.94, address: 'Testikatu 1, 00100 Helsinki' }),
    ).rejects.toThrow(WriteRefused);
  });

  it('cannot edit an approved Place directly, and the Place stays as it was', async () => {
    const id = await arrangeKnownPlace();

    await expect(updatePlace(await participantClient(), id, { seating: true })).rejects.toThrow(WriteRefused);

    expect((await getPlace(anonymousClient(), id))?.attributes.seating).toBe(false);
  });
});

describe('writing without login', () => {
  it('is refused when adding a Place, and nothing is added', async () => {
    const name = `Test: anonymous ${crypto.randomUUID()}`;

    await expect(addPlace(anonymousClient(), { name, latitude: 60.17, longitude: 24.94, address: 'Testikatu 1, 00100 Helsinki' })).rejects.toThrow(WriteRefused);

    const { data } = await serviceRoleClient().from('places').select('id').eq('name', name);
    expect(data).toEqual([]);
  });

  it('is refused when editing a Place, and the Place stays as it was', async () => {
    const id = await arrangeKnownPlace();

    await expect(updatePlace(anonymousClient(), id, { name: 'Test: renamed by no one' })).rejects.toThrow(WriteRefused);

    expect((await getPlace(anonymousClient(), id))?.name).toBe('Test: Kallio library');
  });
});
