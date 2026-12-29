import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { addPastMeetup, deletePastMeetup, InvalidPastMeetup } from '@/lib/past-meetups';
import { getPlace, helsinkiCalendarDate, listPlacesNotVisitedForAWhile, WriteRefused } from '@/lib/place-library';
import { anonymousClient, deleteTestUsers, organizerClient, participantClient, serviceRoleClient } from './local-supabase';

const created: string[] = [];

// Past meetups go with their Place (on delete cascade).
afterAll(async () => {
  if (created.length) await serviceRoleClient().from('places').delete().in('id', created);
  await deleteTestUsers();
});

async function arrangePlace(status: 'approved' | 'pending' = 'approved', dates: string[] = []): Promise<string> {
  const admin = serviceRoleClient();
  const { data, error } = await admin
    .from('places')
    .insert({ name: `Test: past meetups ${crypto.randomUUID()}`, latitude: 60.17, longitude: 24.94, status })
    .select('id')
    .single();
  if (error) throw error;
  created.push(data.id);
  if (dates.length) {
    const { error: datesError } = await admin.from('past_meetups').insert(dates.map((date) => ({ place_id: data.id, date })));
    if (datesError) throw datesError;
  }
  return data.id;
}

/** The dates recorded at a Place, newest first, as a reader with no login sees them. */
async function publicDates(placeId: string): Promise<string[]> {
  return (await getPlace(anonymousClient(), placeId))!.pastMeetups.map((meetup) => meetup.date);
}

/** The Place's line in "not visited for a while", and where it stands against another Place. */
async function historyOf(placeId: string) {
  const all = await listPlacesNotVisitedForAWhile(anonymousClient());
  const index = all.findIndex((place) => place.id === placeId);
  return { index, count: all[index].pastMeetupCount, last: all[index].lastPastMeetupOn };
}

const someoneElse: [string, () => Promise<SupabaseClient>][] = [
  ['a Participant', () => participantClient()],
  ['a reader with no login', async () => anonymousClient()],
];

describe('an Organizer adds a Past meetup', () => {
  it('public at once, with its Instagram link: the count, last date and ordering follow', async () => {
    const placeId = await arrangePlace('approved', ['2024-05-20']);
    const other = await arrangePlace('approved', ['2025-03-01']);
    expect((await historyOf(placeId)).index).toBeLessThan((await historyOf(other)).index);

    await addPastMeetup(await organizerClient(), placeId, {
      date: '2025-10-12',
      instagramUrl: 'https://www.instagram.com/p/abc123/',
    });

    expect((await getPlace(anonymousClient(), placeId))!.pastMeetups).toEqual([
      { date: '2025-10-12', instagramUrl: 'https://www.instagram.com/p/abc123/' },
      { date: '2024-05-20', instagramUrl: null },
    ]);
    const history = await historyOf(placeId);
    expect(history).toMatchObject({ count: 2, last: '2025-10-12' });
    expect(history.index).toBeGreaterThan((await historyOf(other)).index);
  });

  it('is refused for the same Place on the same date, but not for another Place', async () => {
    const organizer = await organizerClient();
    const placeId = await arrangePlace('approved', ['2025-10-12']);
    const other = await arrangePlace();

    const again = addPastMeetup(organizer, placeId, { date: '2025-10-12', instagramUrl: null });
    await expect(again).rejects.toThrow(InvalidPastMeetup);
    await expect(again).rejects.toThrow('The meetup on 12 Oct 2025 is already recorded here.');
    await addPastMeetup(organizer, other, { date: '2025-10-12', instagramUrl: null });

    expect(await publicDates(placeId)).toEqual(['2025-10-12']);
    expect(await publicDates(other)).toEqual(['2025-10-12']);
  });

  it('is refused at a pending Place', async () => {
    const placeId = await arrangePlace('pending');

    await expect(
      addPastMeetup(await organizerClient(), placeId, { date: '2025-10-12', instagramUrl: null }),
    ).rejects.toThrow(WriteRefused);

    const { data } = await serviceRoleClient().from('past_meetups').select('id').eq('place_id', placeId);
    expect(data).toEqual([]);
  });

  it('may be today, but not a day that has not come yet, by the database too', async () => {
    const organizer = await organizerClient();
    const placeId = await arrangePlace();
    const today = helsinkiCalendarDate(new Date());

    await addPastMeetup(organizer, placeId, { date: today, instagramUrl: null });
    await expect(addPastMeetup(organizer, placeId, { date: '2999-01-01', instagramUrl: null })).rejects.toThrow(
      'This date has not come yet.',
    );
    const { error } = await organizer.from('past_meetups').insert({ place_id: placeId, date: '2999-01-01' });

    expect(error?.code).toBe('42501');
    expect(await publicDates(placeId)).toEqual([today]);
  });

  it.each(['', '2025-02-30', '12 Oct 2025'])('is refused without a real date: "%s"', async (date) => {
    await expect(addPastMeetup(anonymousClient(), crypto.randomUUID(), { date, instagramUrl: null })).rejects.toThrow(
      'Pick the date of the meetup.',
    );
  });

  it.each([
    [' www.instagram.com/p/abc/ ', 'https://www.instagram.com/p/abc/'],
    ['http://instagram.com/reel/abc/', 'https://instagram.com/reel/abc/'],
    ['   ', null],
  ])('keeps the link "%s" as %s', async (typed, stored) => {
    const placeId = await arrangePlace();
    await addPastMeetup(await organizerClient(), placeId, { date: '2025-10-12', instagramUrl: typed });
    expect((await getPlace(anonymousClient(), placeId))!.pastMeetups[0].instagramUrl).toBe(stored);
  });

  it.each(['https://example.test/p/abc/', 'https://instagram.com.example.test/', 'javascript:alert(1)', 'our post'])(
    'is refused with a link that is not to Instagram: %s',
    async (instagramUrl) => {
      await expect(
        addPastMeetup(anonymousClient(), crypto.randomUUID(), { date: '2025-10-12', instagramUrl }),
      ).rejects.toThrow('The link must be to Instagram');
    },
  );

  it('without showing readers who added it: who the Organizers are is not public', async () => {
    const placeId = await arrangePlace();
    await addPastMeetup(await organizerClient(), placeId, { date: '2025-10-12', instagramUrl: null });

    for (const reader of [anonymousClient(), await participantClient()]) {
      const { error } = await reader.from('past_meetups').select('created_by').eq('place_id', placeId);
      expect(error?.code).toBe('42501');
    }
  });
});

describe('an Organizer deletes a Past meetup', () => {
  it('whoever recorded it: the count, last date and ordering follow', async () => {
    const placeId = await arrangePlace('approved', ['2024-05-20', '2025-10-12']);
    const other = await arrangePlace('approved', ['2025-03-01']);

    await deletePastMeetup(await organizerClient(), placeId, '2025-10-12');

    expect(await publicDates(placeId)).toEqual(['2024-05-20']);
    const history = await historyOf(placeId);
    expect(history).toMatchObject({ count: 1, last: '2024-05-20' });
    expect(history.index).toBeLessThan((await historyOf(other)).index);
  });

  it('that another Organizer has just deleted, without an error', async () => {
    const placeId = await arrangePlace('approved', ['2024-05-20']);
    await deletePastMeetup(await organizerClient(), placeId, '2025-10-12');
    expect(await publicDates(placeId)).toEqual(['2024-05-20']);
  });
});

describe.each(someoneElse)('%s', (_who, signIn) => {
  it('cannot add a Past meetup', async () => {
    const placeId = await arrangePlace();
    await expect(addPastMeetup(await signIn(), placeId, { date: '2025-10-12', instagramUrl: null })).rejects.toThrow(WriteRefused);
    expect(await publicDates(placeId)).toEqual([]);
  });

  it('cannot delete a Past meetup', async () => {
    const placeId = await arrangePlace('approved', ['2025-10-12']);
    await expect(deletePastMeetup(await signIn(), placeId, '2025-10-12')).rejects.toThrow(WriteRefused);
    expect(await publicDates(placeId)).toEqual(['2025-10-12']);
  });
});

it('nobody changes a Past meetup through the app, an Organizer included', async () => {
  const placeId = await arrangePlace('approved', ['2025-10-12']);
  const { error } = await (await organizerClient()).from('past_meetups').update({ date: '2025-10-13' }).eq('place_id', placeId);
  expect(error?.code).toBe('42501');
});
