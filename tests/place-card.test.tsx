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
});
