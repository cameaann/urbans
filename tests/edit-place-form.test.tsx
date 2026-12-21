// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditPlaceForm } from '@/app/(map)/places/[id]/edit/edit-place-form';
import type { Place } from '@/lib/place-library';

afterEach(cleanup);

const steps: Place = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Helsinki Cathedral steps',
  status: 'approved',
  point: { latitude: 60.1704, longitude: 24.9522 },
  address: 'Unioninkatu 29, 00170 Helsinki',
  description: 'Wide steps above Senate Square.',
  attributes: { indoorOutdoor: 'outdoor', rainShelter: false, seating: true, toiletOrCafe: null, transportStop: true },
  image: null,
  pastMeetups: [],
};

function renderForm(place: Place = steps) {
  render(<EditPlaceForm place={place} action={async () => ({ error: null })} cancelHref={`/places/${place.id}`} />);
}

function checkedIn(group: HTMLElement): string | undefined {
  return within(group).getAllByRole('radio').find((radio) => (radio as HTMLInputElement).checked)?.getAttribute('value') ?? undefined;
}

describe('the form that edits a Place', () => {
  it('is laid out like the card: name, address and description, filled in', () => {
    renderForm();

    expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Helsinki Cathedral steps');
    expect((screen.getByRole('textbox', { name: 'Address' }) as HTMLInputElement).value).toBe('Unioninkatu 29, 00170 Helsinki');
    expect((screen.getByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement).value).toBe('Wide steps above Senate Square.');
    expect(screen.getByText('No image yet')).toBeTruthy();
  });

  it('has the same four tiles as the card, each set to the Place’s value, "not known yet" included', () => {
    renderForm();

    const tiles = within(screen.getByRole('list', { name: 'Place attributes' })).getAllByRole('group');
    expect(tiles.map((tile) => [tile.getAttribute('aria-label'), checkedIn(tile)])).toEqual([
      ['Rain shelter', 'no'],
      ['Somewhere to sit', 'yes'],
      ['Toilet or cafe nearby', 'unknown'],
      ['Transport stop nearby', 'yes'],
    ]);
    expect(checkedIn(screen.getByRole('group', { name: 'Indoor or outdoor' }))).toBe('outdoor');
  });

  it('has no map search, no middle-of-the-map button, and no words about the marker', () => {
    renderForm();

    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: /middle of the map/ })).toBeNull();
    // Editing is about the address itself, so no line under it talks about the marker,
    // and the marker can't be dragged here, so nothing suggests it either.
    expect(screen.queryByText(/marker/i)).toBeNull();
    expect(screen.queryByText(/drag/i)).toBeNull();
  });

  it('ends with Cancel, then Save', () => {
    renderForm();

    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(`/places/${steps.id}`);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });
});
