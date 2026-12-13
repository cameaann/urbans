import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listPlacesForMap, listPlacesNotVisitedForAWhile, PAGE_ROWS } from '@/lib/place-library';
import { anonymousClient, serviceRoleClient } from './local-supabase';

// The API cuts every read at max_rows (1000) without an error (issue #18). These Places alone
// are more than one page, whatever else the local database holds.
const NAME_PREFIX = 'Paging: ';
const COUNT = PAGE_ROWS + 5;

const ids: string[] = [];

beforeAll(async () => {
  const rows = Array.from({ length: COUNT }, (_, i) => ({
    name: `${NAME_PREFIX}${String(i).padStart(4, '0')}`,
    // Spread out, so that no two are duplicates of each other (ADR-0013).
    latitude: 60 + i * 0.001,
    longitude: 24.9,
    status: 'approved',
  }));
  const { data, error } = await serviceRoleClient().from('places').insert(rows).select('id');
  if (error) throw error;
  ids.push(...data.map((row) => row.id as string));
  expect(ids).toHaveLength(COUNT);
});

afterAll(async () => {
  const { error } = await serviceRoleClient().from('places').delete().like('name', `${NAME_PREFIX}%`);
  if (error) throw error;
});

describe('Reading more Places than the API returns at once', () => {
  it('puts every Place on the map, each once', async () => {
    const onMap = (await listPlacesForMap(anonymousClient())).map((place) => place.id);

    expect(onMap.filter((id) => ids.includes(id)).sort()).toEqual([...ids].sort());
    expect(new Set(onMap).size).toBe(onMap.length);
  });

  it('lists every Place under "not visited for a while", each once', async () => {
    const listed = (await listPlacesNotVisitedForAWhile(anonymousClient())).map((place) => place.id);

    expect(listed.filter((id) => ids.includes(id)).sort()).toEqual([...ids].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
});
