import { describe, expect, it } from 'vitest';
import { isOutOfSeason, OUTDOOR_SEASON_MONTHS, outdoorSeasonText, seasonOf } from '@/lib/place-library';

describe('season of a Place (derived from indoor/outdoor)', () => {
  it('is all year for an indoor Place', () => {
    expect(seasonOf('indoor')).toBe('all-year');
  });

  it('is the outdoor season for an outdoor Place', () => {
    expect(seasonOf('outdoor')).toBe('outdoor-season');
  });

  it('is not known when indoor/outdoor is not known', () => {
    expect(seasonOf(null)).toBeNull();
  });
});

describe('out of season', () => {
  it('an outdoor Place is out of season in April and October', () => {
    expect(isOutOfSeason('outdoor', new Date('2026-04-15T12:00:00Z'))).toBe(true);
    expect(isOutOfSeason('outdoor', new Date('2026-10-01T12:00:00Z'))).toBe(true);
    expect(isOutOfSeason('outdoor', new Date('2026-01-20T12:00:00Z'))).toBe(true);
  });

  it('an outdoor Place is in season from May to September', () => {
    expect(isOutOfSeason('outdoor', new Date('2026-05-01T12:00:00Z'))).toBe(false);
    expect(isOutOfSeason('outdoor', new Date('2026-07-15T12:00:00Z'))).toBe(false);
    expect(isOutOfSeason('outdoor', new Date('2026-09-30T12:00:00Z'))).toBe(false);
  });

  it('follows the month in Helsinki, not in UTC', () => {
    // 30 April 22:30 UTC is already 1 May 01:30 in Helsinki.
    expect(isOutOfSeason('outdoor', new Date('2026-04-30T22:30:00Z'))).toBe(false);
    // 30 September 21:30 UTC is already 1 October 00:30 in Helsinki.
    expect(isOutOfSeason('outdoor', new Date('2026-09-30T21:30:00Z'))).toBe(true);
  });

  it('an indoor Place, or one not known yet, is never out of season', () => {
    expect(isOutOfSeason('indoor', new Date('2026-01-20T12:00:00Z'))).toBe(false);
    expect(isOutOfSeason(null, new Date('2026-01-20T12:00:00Z'))).toBe(false);
  });
});

describe('outdoor season as text', () => {
  it('reads as the first and last month of the club rule', () => {
    expect(outdoorSeasonText()).toBe('May–September');
  });

  it('relies on the season being one unbroken run of months in order', () => {
    const [first] = OUTDOOR_SEASON_MONTHS;
    expect(OUTDOOR_SEASON_MONTHS).toEqual(OUTDOOR_SEASON_MONTHS.map((_, i) => first + i));
  });
});
