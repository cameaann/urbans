// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attributeChangeFromForm, attributesFromForm, PlaceCard } from '@/components/place-card';
import type { Place, PlaceChange } from '@/lib/place-library';

afterEach(cleanup);

const JULY = new Date('2026-07-15T12:00:00Z');

const nothingKnown: Place = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Hakaniemi Market Hall',
  status: 'approved',
  point: { latitude: 60.1795, longitude: 24.951 },
  address: null,
  description: null,
  attributes: { indoorOutdoor: null, rainShelter: null, seating: null, toiletOrCafe: null, transportStop: null },
  image: null,
  pastMeetups: [],
};

const kaivopuisto: Place = {
  ...nothingKnown,
  name: 'Kaivopuisto shore',
  attributes: { indoorOutdoor: 'outdoor', rainShelter: false, seating: true, toiletOrCafe: null, transportStop: true },
};

function tiles() {
  return within(screen.getByRole('list', { name: 'Place attributes' })).getAllByRole('listitem');
}

/** What a screen reader announces for each attribute tile. */
function spokenTiles() {
  return tiles().map((tile) => spokenText(tile));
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
    expect(screen.getByText('Indoor or outdoor not known yet')).toBeTruthy();
    expect(spokenTiles()).toEqual([
      'Rain shelter: not known yet',
      'Somewhere to sit: not known yet',
      'Toilet or cafe nearby: not known yet',
      'Transport stop nearby: not known yet',
    ]);
    expect(screen.getByText('not known yet')).toBeTruthy(); // the key under the tiles
  });

  it('says what the Place is and its season under the name', () => {
    render(<PlaceCard place={kaivopuisto} today={JULY} />);
    expect(screen.getByText('Outdoor · May–September only')).toBeTruthy();
    cleanup();

    render(<PlaceCard place={{ ...nothingKnown, attributes: { ...nothingKnown.attributes, indoorOutdoor: 'indoor' } }} today={JULY} />);
    expect(screen.getByText('Indoor · All year')).toBeTruthy();
  });

  it('says yes, no and not known yet in each tile, with "?" only on the not-known one', () => {
    render(<PlaceCard place={kaivopuisto} today={JULY} />);

    expect(spokenTiles()).toEqual([
      'Rain shelter: no',
      'Somewhere to sit: yes',
      'Toilet or cafe nearby: not known yet',
      'Transport stop nearby: yes',
    ]);
    expect(within(screen.getByRole('list', { name: 'Place attributes' })).getAllByText('?')).toHaveLength(1);
  });

  it('gives yes, no and not-known tiles each their own look', () => {
    render(<PlaceCard place={kaivopuisto} today={JULY} />);

    // The look of each state lives in its tile class (globals.css).
    expect(tiles().map((tile) => tile.className)).toEqual(['tile tile-no', 'tile tile-yes', 'tile tile-unknown', 'tile tile-yes']);
  });

  it('explains "?" only when some tile is not known yet', () => {
    const allKnown: Place = { ...kaivopuisto, attributes: { ...kaivopuisto.attributes, toiletOrCafe: true } };
    render(<PlaceCard place={allKnown} today={JULY} />);

    expect(screen.queryByText('not known yet')).toBeNull();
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

  it('marks a pending Place "waiting for approval", and an approved one not', () => {
    render(<PlaceCard place={{ ...nothingKnown, status: 'pending' }} today={JULY} />);
    expect(screen.getByText('Waiting for approval')).toBeTruthy();
    cleanup();

    render(<PlaceCard place={nothingKnown} today={JULY} />);
    expect(screen.queryByText('Waiting for approval')).toBeNull();
  });

  it('shows the description when there is one', () => {
    render(<PlaceCard place={{ ...nothingKnown, description: 'Warm, with a cafe upstairs.' }} today={JULY} />);
    expect(screen.getByText('Warm, with a cafe upstairs.')).toBeTruthy();
  });

  describe('the address', () => {
    it('shows under the name, so two Places of one name can be told apart', () => {
      render(<PlaceCard place={{ ...nothingKnown, address: 'Hämeentie 1, 00530 Helsinki' }} today={JULY} />);

      const name = screen.getByRole('heading', { level: 1, name: 'Hakaniemi Market Hall' });
      const address = screen.getByText('Hämeentie 1, 00530 Helsinki');
      expect(address.tagName).toBe('ADDRESS');
      // In the reading order, right after the name.
      expect(name.compareDocumentPosition(address) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('is left out for a Place without one, such as a seeded Place', () => {
      const { container } = render(<PlaceCard place={nothingKnown} today={JULY} />);

      expect(container.querySelector('address')).toBeNull();
    });
  });

  describe('the way to edit the Place', () => {
    it('is a pencil under the image, named "Edit Place", for someone who may edit', () => {
      render(<PlaceCard place={kaivopuisto} today={JULY} editHref="/places/1/edit" />);

      const edit = screen.getByRole('link', { name: 'Edit Place' });
      expect(edit.getAttribute('href')).toBe('/places/1/edit');
      expect(edit.closest('.place-intro')).not.toBeNull();
    });

    it('is not there for a reader', () => {
      render(<PlaceCard place={kaivopuisto} today={JULY} />);

      expect(screen.queryByRole('link', { name: 'Edit Place' })).toBeNull();
    });
  });

  describe('setting attributes', () => {
    /** Stands in for the server action: records the change each submitted form asks for. */
    function recordingAction() {
      const sent: (PlaceChange | null)[] = [];
      const action = vi.fn(async (data: FormData) => {
        sent.push(attributeChangeFromForm(data));
      });
      return { action, sent };
    }

    it('offers no way to set them to a reader', () => {
      render(<PlaceCard place={kaivopuisto} today={JULY} />);

      expect(screen.queryAllByRole('button')).toEqual([]);
    });

    it('lets a not-known-yet tile be filled in directly', async () => {
      const { action, sent } = recordingAction();
      render(<PlaceCard place={kaivopuisto} today={JULY} setAttribute={action} />);

      fireEvent.click(screen.getByRole('button', { name: 'Toilet or cafe nearby: yes' }));

      await waitFor(() => expect(sent).toEqual([{ toiletOrCafe: true }]));
    });

    it('offers no change of a known value on the card: that is done on the edit page', () => {
      render(<PlaceCard place={kaivopuisto} today={JULY} setAttribute={recordingAction().action} />);

      // Outdoor is known, and so are three tiles: only the not-known-yet tile has buttons.
      expect(screen.queryByText('Change')).toBeNull();
      expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
        'Toilet or cafe nearby: yes',
        'Toilet or cafe nearby: no',
      ]);
    });

    it('lets indoor or outdoor be filled in when not known yet', async () => {
      const { action, sent } = recordingAction();
      render(<PlaceCard place={nothingKnown} today={JULY} setAttribute={action} />);

      fireEvent.click(screen.getByRole('button', { name: 'Indoor or outdoor: outdoor' }));

      await waitFor(() => expect(sent).toEqual([{ indoorOutdoor: 'outdoor' }]));
    });

    it('reads all five attributes from the edit form, "not known yet" included', () => {
      const data = new FormData();
      for (const [key, value] of Object.entries({
        indoorOutdoor: 'outdoor',
        rainShelter: 'yes',
        seating: 'no',
        toiletOrCafe: 'unknown',
        transportStop: 'yes',
      })) {
        data.set(key, value);
      }

      expect(attributesFromForm(data)).toEqual({
        indoorOutdoor: 'outdoor',
        rainShelter: true,
        seating: false,
        toiletOrCafe: null,
        transportStop: true,
      });
      data.set('seating', 'maybe');
      expect(attributesFromForm(data)).toBeNull();
    });

    it('reads no change from a form the card never sends', () => {
      const form = (fields: Record<string, string>) => {
        const data = new FormData();
        for (const [key, value] of Object.entries(fields)) data.set(key, value);
        return data;
      };

      expect(attributeChangeFromForm(form({ attribute: 'seating', value: 'outdoor' }))).toBeNull();
      expect(attributeChangeFromForm(form({ attribute: 'indoorOutdoor', value: 'yes' }))).toBeNull();
      expect(attributeChangeFromForm(form({ attribute: 'name', value: 'yes' }))).toBeNull();
      expect(attributeChangeFromForm(form({}))).toBeNull();
    });
  });

  describe('Past meetups', () => {
    it('says there are none yet for a Place the club has not sketched at', () => {
      render(<PlaceCard place={nothingKnown} today={JULY} />);

      expect(screen.getByRole('heading', { level: 2, name: 'Past meetups' })).toBeTruthy();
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
        '12 Oct 2026',
        '3 Sep 2025',
        '20 May 2024',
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

describe('Place image on the card', () => {
  const withImage: Place = {
    ...kaivopuisto,
    image: { url: 'https://example.test/storage/v1/object/public/place-images/a/b.jpg', author: 'Anna' },
  };

  it('shows the image large at the top, always with its author', () => {
    render(<PlaceCard place={withImage} today={JULY} />);

    const image = screen.getByRole('img', { name: 'Kaivopuisto shore' });
    expect(image.getAttribute('src')).toBe(withImage.image!.url);
    expect(image.closest('figure')?.textContent).toContain('by Anna');
  });

  it('without an image, shows the empty slot and no author', () => {
    render(<PlaceCard place={kaivopuisto} today={JULY} />);

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('No image yet')).toBeTruthy();
    expect(screen.queryByText(/^by /)).toBeNull();
  });

  it('offers an Organizer to add an image, or to change the one there', () => {
    render(<PlaceCard place={kaivopuisto} today={JULY} imageHref="/places/x/image" />);
    expect(screen.getByRole('link', { name: 'Add an image' }).getAttribute('href')).toBe('/places/x/image');
    cleanup();

    render(<PlaceCard place={withImage} today={JULY} imageHref="/places/x/image" />);
    expect(screen.getByRole('link', { name: 'Change image' }).getAttribute('href')).toBe('/places/x/image');
  });

  it('offers no change to someone who may not make one', () => {
    render(<PlaceCard place={withImage} today={JULY} />);

    expect(screen.queryByRole('link', { name: 'Change image' })).toBeNull();
  });
});
