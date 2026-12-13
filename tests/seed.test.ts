import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { getPlace, listPlacesForMap, PAGE_ROWS, parseSeedList, seedPlaces, type SeedList } from '@/lib/place-library';
import { anonymousClient, serviceRoleClient } from './local-supabase';

const SAMPLE_FILE = new URL('./fixtures/sample-seed-list.json', import.meta.url);
const sampleText = readFileSync(SAMPLE_FILE, 'utf8');
const sample = (): SeedList => parseSeedList(JSON.parse(sampleText));

const NAME_PREFIX = 'Sample: ';

// Every Place a test here creates is named "Sample: ..."; Past meetups go with them (on delete cascade).
afterEach(async () => {
  const { error } = await serviceRoleClient().from('places').delete().like('name', `${NAME_PREFIX}%`);
  if (error) throw error;
});

async function seededPlaces() {
  const onMap = (await listPlacesForMap(anonymousClient())).filter((p) => p.name.startsWith(NAME_PREFIX));
  return Promise.all(onMap.map(async (p) => ({ ...p, place: await getPlace(anonymousClient(), p.id) })));
}

describe('Seeding Places and Past meetups from a reviewed list', () => {
  it('adds the listed Places as approved, with every attribute not known yet, and their Past meetups', async () => {
    await seedPlaces(serviceRoleClient(), sample());

    const places = await seededPlaces();

    expect(places.map((p) => p.name).sort()).toEqual([
      'Sample: island fortress gate',
      'Sample: library reading room',
      'Sample: old harbour crane',
    ]);
    const crane = places.find((p) => p.name === 'Sample: old harbour crane')!;
    expect(crane).toMatchObject({ latitude: 60.1612, longitude: 24.9571 });
    expect(crane.place).toMatchObject({
      description: null,
      attributes: { indoorOutdoor: null, rainShelter: null, seating: null, toiletOrCafe: null, transportStop: null },
      pastMeetups: [
        { date: '2025-08-23', instagramUrl: null },
        { date: '2024-06-01', instagramUrl: null },
      ],
    });
  });

  it('gives the same data when run twice as when run once', async () => {
    const first = await seedPlaces(serviceRoleClient(), sample());
    const once = await seededPlaces();

    const second = await seedPlaces(serviceRoleClient(), sample());

    expect(await seededPlaces()).toEqual(once);
    expect(first).toEqual({ placesAdded: 3, pastMeetupsAdded: 3 });
    expect(second).toEqual({ placesAdded: 0, pastMeetupsAdded: 0 });
  });

  it('on a later run adds only what is new, and leaves a Place matched by name as it is', async () => {
    await seedPlaces(serviceRoleClient(), sample());
    const crane = (await seededPlaces()).find((p) => p.name === 'Sample: old harbour crane')!;
    // Meanwhile someone filled in an attribute.
    await serviceRoleClient().from('places').update({ seating: true }).eq('id', crane.id);

    await seedPlaces(serviceRoleClient(), {
      places: [{ name: 'Sample: old harbour crane', latitude: 60.2, longitude: 25.0, pastMeetups: ['2024-06-01', '2026-05-30'] }],
    });

    const after = (await seededPlaces()).find((p) => p.name === 'Sample: old harbour crane')!;
    expect(after).toMatchObject({ id: crane.id, latitude: 60.1612, longitude: 24.9571 });
    expect(after.place?.attributes.seating).toBe(true);
    expect(after.place?.pastMeetups.map((m) => m.date)).toEqual(['2026-05-30', '2025-08-23', '2024-06-01']);
  });
});

describe('Matching a Place by name', () => {
  it('matches an approved Place whose name differs only in capital letters and spaces', async () => {
    const { data: existing, error } = await serviceRoleClient()
      .from('places')
      .insert({ name: 'Sample:  Old Harbour  CRANE', latitude: 60.1612, longitude: 24.9571, status: 'approved' })
      .select('id')
      .single();
    if (error) throw error;

    await seedPlaces(serviceRoleClient(), sample());

    const cranes = (await seededPlaces()).filter((p) => p.name.toLowerCase().includes('crane'));
    expect(cranes.map((p) => p.id)).toEqual([existing.id]);
    expect(cranes[0].place?.pastMeetups).toHaveLength(2);
  });

  it('of two approved Places with the same name and the same creation time, always matches the same one', async () => {
    // Inserted in one request, so both get the same created_at.
    const twin = { name: 'Sample: market square', latitude: 60.1676, longitude: 24.9526, status: 'approved' };
    const { data: twins, error } = await serviceRoleClient().from('places').insert([twin, twin]).select('id');
    if (error) throw error;
    // The match is the one with the lower id; uuids in lower-case hex sort the same as in the database.
    const [expected] = twins.map((t) => t.id as string).sort();
    const marketSquare = (date: string) => ({ places: [{ ...twin, pastMeetups: [date] }].map(({ status, ...p }) => p) });

    await seedPlaces(serviceRoleClient(), marketSquare('2024-04-13'));
    await seedPlaces(serviceRoleClient(), marketSquare('2025-04-12'));

    const withMeetups = (await seededPlaces()).filter((p) => p.place?.pastMeetups.length);
    expect(withMeetups.map((p) => p.id)).toEqual([expected]);
    expect(withMeetups[0].place?.pastMeetups.map((m) => m.date)).toEqual(['2025-04-12', '2024-04-13']);
  });

  it('matches "ä" and "ö" however the keyboard wrote them', async () => {
    // One character for "ö" (NFC, as most keyboards write it) ...
    const { data: existing, error } = await serviceRoleClient()
      .from('places')
      .insert({ name: 'Sample: Töölönlahti', latitude: 60.18, longitude: 24.935, status: 'approved' })
      .select('id')
      .single();
    if (error) throw error;

    // ... and "o" plus a combining mark (NFD, as macOS may save it).
    await seedPlaces(serviceRoleClient(), { places: [{ ...toolo, name: 'Sample: Töölönlahti' }] });

    const places = (await seededPlaces()).filter((p) => p.latitude === 60.18);
    expect(places.map((p) => p.id)).toEqual([existing.id]);
  });

  it('keeps one tidy Place even for a list that did not go through parseSeedList', async () => {
    await seedPlaces(serviceRoleClient(), {
      places: [
        { ...toolo, name: ' Sample:  Töölönlahti ' },
        { ...toolo, name: 'sample: TÖÖLÖNLAHTI', pastMeetups: ['2025-09-06'] },
      ],
    });

    const places = (await seededPlaces()).filter((p) => p.latitude === 60.18);
    expect(places.map((p) => p.name)).toEqual(['Sample: Töölönlahti']);
    expect(places[0].place?.pastMeetups.map((m) => m.date)).toEqual(['2025-09-06', '2024-08-17']);
  });
});

const toolo = { name: 'Sample: Töölönlahti', latitude: 60.18, longitude: 24.935, pastMeetups: ['2024-08-17'] };

describe('Running the seed again after people changed the Places', () => {
  it('finds a seeded Place that an Organizer renamed and moved, and adds no copy under the old name', async () => {
    await seedPlaces(serviceRoleClient(), sample());
    const crane = (await seededPlaces()).find((p) => p.name === 'Sample: old harbour crane')!;
    const { error } = await serviceRoleClient()
      .from('places')
      .update({ name: 'Sample: harbour crane by the market', latitude: 60.1615, longitude: 24.958 })
      .eq('id', crane.id);
    if (error) throw error;

    const rerun = await seedPlaces(serviceRoleClient(), {
      places: [{ name: 'Sample: old harbour crane', latitude: 60.1612, longitude: 24.9571, pastMeetups: ['2026-05-30'] }],
    });

    expect(rerun).toEqual({ placesAdded: 0, pastMeetupsAdded: 1 });
    const cranes = (await seededPlaces()).filter((p) => p.name.includes('crane'));
    expect(cranes.map((p) => [p.id, p.name])).toEqual([[crane.id, 'Sample: harbour crane by the market']]);
    expect(cranes[0].place?.pastMeetups.map((m) => m.date)).toEqual(['2026-05-30', '2025-08-23', '2024-06-01']);
  });

  it('remembers a Place it matched by name, so a rename after that does not lose it either', async () => {
    const { data: existing, error } = await serviceRoleClient()
      .from('places')
      .insert({ name: 'Sample: Old Harbour Crane', latitude: 60.1612, longitude: 24.9571, status: 'approved' })
      .select('id')
      .single();
    if (error) throw error;
    await seedPlaces(serviceRoleClient(), sample());
    const { error: renameError } = await serviceRoleClient()
      .from('places')
      .update({ name: 'Sample: the crane' })
      .eq('id', existing.id);
    if (renameError) throw renameError;

    expect(await seedPlaces(serviceRoleClient(), sample())).toEqual({ placesAdded: 0, pastMeetupsAdded: 0 });
    expect((await seededPlaces()).filter((p) => p.name.includes('rane')).map((p) => p.id)).toEqual([existing.id]);
  });

  it('finds the seeded Places when more than one page of newer Places was added since', async () => {
    await seedPlaces(serviceRoleClient(), sample());
    // Newer Places come first in the seed's read, so the seeded ones fall past the first page.
    const newer = Array.from({ length: PAGE_ROWS + 5 }, (_, i) => ({
      name: `${NAME_PREFIX}newer ${i}`,
      latitude: 61 + i * 0.001,
      longitude: 25.5,
      status: 'approved',
    }));
    const { error } = await serviceRoleClient().from('places').insert(newer);
    if (error) throw error;

    expect(await seedPlaces(serviceRoleClient(), sample())).toEqual({ placesAdded: 0, pastMeetupsAdded: 0 });
    const { count, error: countError } = await serviceRoleClient()
      .from('places')
      .select('id', { count: 'exact', head: true })
      .eq('name', 'Sample: old harbour crane');
    if (countError) throw countError;
    expect(count).toBe(1);
  });
});

describe('Seeding next to a pending Place', () => {
  it('does not match a pending Place of the same name, so the seeded one is approved and the pending one waits', async () => {
    const { data: pending, error } = await serviceRoleClient()
      .from('places')
      .insert({ name: 'Sample: old harbour crane', latitude: 60.3, longitude: 25.1, status: 'pending' })
      .select('id')
      .single();
    if (error) throw error;

    await seedPlaces(serviceRoleClient(), sample());

    const crane = (await seededPlaces()).find((p) => p.name === 'Sample: old harbour crane')!;
    expect(crane.id).not.toBe(pending.id);
    expect(crane.place?.pastMeetups).toHaveLength(2);
    expect(await getPlace(anonymousClient(), pending.id)).toBeNull();
  });
});

describe('The seed list file', () => {
  const crane = { name: 'Sample: old harbour crane', latitude: 60.1612, longitude: 24.9571, pastMeetups: ['2024-06-01'] };

  it('holds Place names, points and Past meetup dates only', () => {
    expect(parseSeedList({ places: [crane] })).toEqual({ places: [crane] });
  });

  it('keeps names without surrounding or doubled spaces', () => {
    expect(parseSeedList({ places: [{ ...crane, name: ' Sample:  old harbour   crane ' }] }).places[0].name).toBe(
      'Sample: old harbour crane',
    );
  });

  it('is refused when a date has not come yet, since every date in it is a Past meetup', () => {
    // 30 May 2026, 12:00 in Helsinki.
    const today = new Date('2026-05-30T09:00:00Z');
    const withDate = (date: string) => ({ places: [{ ...crane, pastMeetups: [date] }] });

    expect(parseSeedList(withDate('2026-05-30'), today).places[0].pastMeetups).toEqual(['2026-05-30']);
    expect(() => parseSeedList(withDate('2026-05-31'), today)).toThrow(/places\[0\].*2026-05-31/);
    expect(() => parseSeedList(withDate('2062-05-30'), today)).toThrow(/2062-05-30/);
  });

  it('counts today by the Helsinki date, wherever the command runs', () => {
    // 31 May 2026, 01:00 in Helsinki, but still 30 May in UTC.
    const justAfterMidnight = new Date('2026-05-30T22:00:00Z');

    expect(() => parseSeedList({ places: [{ ...crane, pastMeetups: ['2026-05-31'] }] }, justAfterMidnight)).not.toThrow();
  });

  it('is refused when two entries have the same name, whatever the capital letters and spaces', () => {
    expect(() => parseSeedList({ places: [crane, { ...crane, latitude: 60.2 }] })).toThrow(/Sample: old harbour crane/);
    expect(() => parseSeedList({ places: [crane, { ...crane, name: 'Sample: Old Harbour  Crane' }] })).toThrow(
      /Sample: Old Harbour Crane/,
    );
  });

  it('is refused when an entry carries anything else, such as who posted it', () => {
    expect(() => parseSeedList({ places: [{ ...crane, postedBy: 'Anna' }] })).toThrow(/postedBy/);
    expect(() => parseSeedList({ places: [crane], exportedFrom: 'chat' })).toThrow(/exportedFrom/);
  });

  it('is refused when a name, point or date is not usable', () => {
    expect(() => parseSeedList({ places: [{ ...crane, name: '  ' }] })).toThrow(/name/);
    expect(() => parseSeedList({ places: [{ ...crane, latitude: 91 }] })).toThrow(/latitude/);
    expect(() => parseSeedList({ places: [{ ...crane, longitude: '24.9' }] })).toThrow(/longitude/);
    expect(() => parseSeedList({ places: [{ ...crane, pastMeetups: ['2024-02-30'] }] })).toThrow(/2024-02-30/);
    expect(() => parseSeedList({ places: [{ ...crane, pastMeetups: ['1 June 2024'] }] })).toThrow(/1 June 2024/);
    expect(() => parseSeedList({ places: crane })).toThrow(/places/);
  });

  it('committed for the tests is a valid seed list with no phone numbers or emails in its names', () => {
    // Parsing leaves names as the only free text in the file.
    const names = sample().places.map((p) => p.name);
    for (const name of names) {
      // 7 or more digits, allowing spaces and dashes between them, as in "+358 40 123 4567".
      expect(name).not.toMatch(/\d(?:[\s-]?\d){6,}/);
      expect(name).not.toContain('@');
    }
  });
});
