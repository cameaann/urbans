// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PlaceCard } from '@/components/place-card';
import type { Place } from '@/lib/place-library';

afterEach(cleanup);

const JULY = new Date('2026-07-15T12:00:00Z');

const nothingKnown: Place = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Hakaniemi Market Hall',
  description: null,
  attributes: { indoorOutdoor: null, rainShelter: null, seating: null, toiletOrCafe: null, transportStop: null },
  pastMeetups: [],
};

/** What a screen reader announces for each attribute tile. */
function spokenTiles() {
  const list = screen.getByRole('list', { name: 'Place attributes' });
  return within(list)
    .getAllByRole('listitem')
    .map((tile) => spokenText(tile));
}

function spokenText(element: Element): string {
  return [...element.childNodes]
    .map((node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
      if (node instanceof Element && node.getAttribute('aria-hidden') !== 'true') return spokenText(node);
      return '';
    })
    .join('')
    .trim();
}

describe('Place card', () => {
  it('renders a complete card for a Place with nothing known about it', () => {
    render(<PlaceCard place={nothingKnown} today={JULY} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Hakaniemi Market Hall' })).toBeTruthy();
    expect(screen.getByText('No image yet')).toBeTruthy();
    expect(spokenTiles()).toEqual([
      'Indoor or outdoor: not known yet',
      'Rain shelter: not known yet',
      'Somewhere to sit: not known yet',
      'Toilet or cafe nearby: not known yet',
      'Transport stop: not known yet',
      'Season: not known yet',
    ]);
    expect(screen.getByText('not known yet')).toBeTruthy(); // the legend
  });

  it('says yes and no as facts, and marks only not-known tiles with "?"', () => {
    const kaivopuisto: Place = {
      ...nothingKnown,
      name: 'Kaivopuisto shore',
      attributes: { indoorOutdoor: 'outdoor', rainShelter: false, seating: true, toiletOrCafe: null, transportStop: true },
    };

    render(<PlaceCard place={kaivopuisto} today={JULY} />);

    expect(spokenTiles()).toEqual([
      'Outdoor',
      'No rain shelter',
      'Somewhere to sit',
      'Toilet or cafe nearby: not known yet',
      'Transport stop nearby',
      'May–September only',
    ]);
    // Exactly one tile is not known yet, and only it carries the "?" badge.
    expect(screen.getAllByText('?')).toHaveLength(1);
  });

  it('gives yes, no and not-known tiles each their own look', () => {
    const kaivopuisto: Place = {
      ...nothingKnown,
      attributes: { indoorOutdoor: 'outdoor', rainShelter: false, seating: true, toiletOrCafe: null, transportStop: true },
    };

    render(<PlaceCard place={kaivopuisto} today={JULY} />);

    // The look of each state lives in its tile class (globals.css); the legend uses the same three.
    const looks = within(screen.getByRole('list', { name: 'Place attributes' }))
      .getAllByRole('listitem')
      .map((tile) => tile.className);
    expect(looks).toEqual([
      'tile tile-yes',
      'tile tile-no',
      'tile tile-yes',
      'tile tile-unknown',
      'tile tile-yes',
      'tile tile-yes',
    ]);
  });

  it('shows an indoor Place as suitable all year', () => {
    const oodi: Place = { ...nothingKnown, attributes: { ...nothingKnown.attributes, indoorOutdoor: 'indoor' } };

    render(<PlaceCard place={oodi} today={JULY} />);

    expect(spokenTiles()).toContain('Indoor');
    expect(spokenTiles()).toContain('All year (indoors)');
  });

  describe('out-of-season note', () => {
    const NOTE = /Out of season now/;
    const JANUARY = new Date('2026-01-20T12:00:00Z');
    const outdoor: Place = { ...nothingKnown, attributes: { ...nothingKnown.attributes, indoorOutdoor: 'outdoor' } };
    const indoor: Place = { ...nothingKnown, attributes: { ...nothingKnown.attributes, indoorOutdoor: 'indoor' } };

    it('shows for an outdoor Place outside May to September', () => {
      render(<PlaceCard place={outdoor} today={JANUARY} />);
      expect(screen.getByText(NOTE)).toBeTruthy();
    });

    it('does not show for an outdoor Place in season', () => {
      render(<PlaceCard place={outdoor} today={JULY} />);
      expect(screen.queryByText(NOTE)).toBeNull();
    });

    it('does not show for an indoor Place, or one not known yet, in winter', () => {
      render(<PlaceCard place={indoor} today={JANUARY} />);
      expect(screen.queryByText(NOTE)).toBeNull();
      cleanup();
      render(<PlaceCard place={nothingKnown} today={JANUARY} />);
      expect(screen.queryByText(NOTE)).toBeNull();
    });
  });

  it('shows the description when there is one', () => {
    render(<PlaceCard place={{ ...nothingKnown, description: 'Warm, with a cafe upstairs.' }} today={JULY} />);
    expect(screen.getByText('Warm, with a cafe upstairs.')).toBeTruthy();
  });

  describe('Past meetups', () => {
    it('says there are none yet for a Place the club has not sketched at', () => {
      render(<PlaceCard place={nothingKnown} today={JULY} />);

      expect(screen.getByText('No past meetups yet')).toBeTruthy();
      expect(screen.queryByRole('list', { name: 'Past meetups' })).toBeNull();
    });

    it('shows the count, the last date and every date newest first, linking to Instagram where there is a post', () => {
      const place: Place = {
        ...nothingKnown,
        pastMeetups: [
          { date: '2026-10-12', instagramUrl: 'https://www.instagram.com/p/abc123/' },
          { date: '2025-09-03', instagramUrl: null },
          { date: '2024-05-20', instagramUrl: 'https://www.instagram.com/p/xyz789/' },
        ],
      };

      render(<PlaceCard place={place} today={JULY} />);

      expect(screen.getByText('3 past meetups, last on 12 Oct 2026')).toBeTruthy();
      const list = screen.getByRole('list', { name: 'Past meetups' });
      expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        '12 Oct 2026 on Instagram',
        '3 Sep 2025',
        '20 May 2024 on Instagram',
      ]);
      expect(within(list).getByRole('link', { name: '12 Oct 2026 on Instagram' }).getAttribute('href')).toBe(
        'https://www.instagram.com/p/abc123/',
      );
      expect(within(list).getAllByRole('link')).toHaveLength(2);
    });

    it('says "1 past meetup" for a single one', () => {
      render(<PlaceCard place={{ ...nothingKnown, pastMeetups: [{ date: '2026-01-04', instagramUrl: null }] }} today={JULY} />);

      expect(screen.getByText('1 past meetup, last on 4 Jan 2026')).toBeTruthy();
    });
  });
});
