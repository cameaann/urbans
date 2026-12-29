// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlaceCard } from '@/components/place-card';
import { changedFields } from '@/components/place-change';
import { EditPlaceForm } from '@/app/(map)/places/[id]/edit/edit-place-form';
import { formValuesOf, withChange, type Place, type PlaceChange } from '@/lib/place-library';

afterEach(cleanup);

const quay: Place = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Main quay',
  status: 'approved',
  point: { latitude: 60.1475, longitude: 24.9883 },
  address: null,
  description: 'By the ferry.',
  attributes: { indoorOutdoor: null, rainShelter: false, seating: null, toiletOrCafe: null, transportStop: null },
  image: null,
  pastMeetups: [],
};

describe('what a change would do, in words', () => {
  const words = (change: PlaceChange) => changedFields(formValuesOf(quay), change).map(({ label, from, to }) => [label, from, to]);

  it('names each changed field with its value now and the one suggested', () => {
    expect(
      words({ name: 'Old quay', address: 'Suomenlinna 1', description: null, indoorOutdoor: 'outdoor', rainShelter: null, seating: true }),
    ).toEqual([
      ['Name', 'Main quay', 'Old quay'],
      ['Address', 'None', 'Suomenlinna 1'],
      ['Description', 'By the ferry.', 'None'],
      ['Indoor or outdoor', 'Not known yet', 'Outdoor'],
      ['Rain shelter', 'No', 'Not known yet'],
      ['Somewhere to sit', 'Not known yet', 'Yes'],
    ]);
  });

  it('says how far the point moves', () => {
    expect(words({ latitude: 60.1485, longitude: 24.9883 })).toEqual([['Point on the map', null, 'moved by about 111 m']]);
    expect(words({ latitude: 60.1675, longitude: 24.9883 })).toEqual([['Point on the map', null, 'moved by about 2.2 km']]);
  });

  it('leaves out a field that already has the suggested value', () => {
    expect(words({ rainShelter: false, name: 'Main quay' })).toEqual([]);
  });
});

describe('the card, for the author of a pending edit', () => {
  it('marks the changed tile, still showing its current value, and asks nothing more there', () => {
    render(
      <PlaceCard
        place={quay}
        today={new Date('2026-07-15T12:00:00Z')}
        setAttribute={vi.fn()}
        suggestedFields={changedFields(formValuesOf(quay), { seating: true })}
      />,
    );
    const [, seating, toilet] = within(screen.getByRole('list', { name: 'Place attributes' })).getAllByRole('listitem');

    expect(seating.textContent).toContain('not known yet');
    expect(seating.textContent).toContain('New value you suggested: Yes, waiting for approval');
    expect(within(seating).queryByRole('button')).toBeNull();
    expect(toilet.textContent).not.toContain('you suggested');
    expect(within(toilet).getAllByRole('button')).toHaveLength(2);
  });

  it('says which field a suggestion is for, so an address is not taken for an image', () => {
    const { container } = render(
      <PlaceCard
        place={quay}
        today={new Date('2026-07-15T12:00:00Z')}
        suggestedFields={changedFields(formValuesOf(quay), { address: 'Suomenlinna 1, 00190 Helsinki' })}
      />,
    );

    expect(container.textContent).toContain('New address you suggested: Suomenlinna 1, 00190 Helsinki, waiting for approval');
  });
});

describe('the edit form, for a change that will wait for approval', () => {
  it('goes on from what was already suggested, and says the change waits', () => {
    render(
      <EditPlaceForm
        place={withChange(quay, { name: 'Old quay', description: null })}
        action={async () => ({ error: null })}
        cancelHref="/"
        asSuggestion
      />,
    );

    expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Old quay');
    expect((screen.getByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByText(/once an Organizer approves them/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Suggest changes' })).toBeTruthy();
  });
});
