// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditPlaceForm } from '@/app/(map)/places/[id]/edit/edit-place-form';
import { PlaceForm } from '@/app/(map)/places/place-form';
import type { Place, PlaceImage } from '@/lib/place-library';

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

function renderForm(place: Place = steps, image: { canRemoveImage?: boolean; imageNeedsAddress?: boolean; waitingImage?: PlaceImage } = {}) {
  render(
    <EditPlaceForm
      place={place}
      action={async () => ({ error: null })}
      cancelHref={`/places/${place.id}`}
      {...image}
    />,
  );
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
    expect(screen.getByText('Add an image')).toBeTruthy();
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

describe('the image slot of the edit form', () => {
  const withImage: Place = { ...steps, image: { url: 'https://example.test/place-images/a/b.jpg', author: 'Anna' } };
  const form = () => screen.getByRole('button', { name: 'Save' }).closest('form')!;

  beforeEach(() => {
    // jsdom has no object URLs; the preview only needs one to point at.
    URL.createObjectURL = vi.fn(() => 'blob:chosen');
    URL.revokeObjectURL = vi.fn();
  });

  it('is where the image is chosen, and asks nothing else until it is', () => {
    renderForm();

    expect(screen.getByLabelText('Choose an image')).toBeTruthy();
    expect(screen.getByText('Add an image')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Author' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('shows the chosen image at once, and asks for its author and the confirmation', () => {
    renderForm();

    const file = new File(['x'], 'sketch.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Choose an image'), { target: { files: [file] } });

    expect(screen.getByRole('img', { name: steps.name }).getAttribute('src')).toBe('blob:chosen');
    const author = screen.getByRole('textbox', { name: 'Author' });
    expect((author as HTMLInputElement).required).toBe(true);
    expect((screen.getByRole('checkbox', { name: /I made this/ }) as HTMLInputElement).required).toBe(true);
    fireEvent.input(author, { target: { value: 'Mia' } });
    expect(screen.getByText('by Mia')).toBeTruthy();
  });

  it('lets an Organizer mark the image there now for removal, sent with Save, and keep it after all', () => {
    renderForm(withImage, { canRemoveImage: true });

    fireEvent.click(screen.getByRole('button', { name: 'Remove the image' }));
    expect(new FormData(form()).get('image-remove')).toBe('yes');
    expect(screen.getByText(/will be removed when you save/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(new FormData(form()).get('image-remove')).toBeNull();
    expect(screen.getByText('by Anna')).toBeTruthy();
  });

  it('lets a Participant choose another image, but not remove the one there', () => {
    renderForm(withImage);

    expect(screen.getByLabelText('Choose a new image')).toBeTruthy();
    expect(screen.getByText('by Anna')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove the image' })).toBeNull();
    expect(screen.queryByText(/waiting for approval/)).toBeNull();
  });

  it('takes no image from a Participant for a Place without an address, and says why', () => {
    renderForm({ ...withImage, address: null }, { imageNeedsAddress: true });

    expect(screen.getByText('An image can be added once this Place has an address.')).toBeTruthy();
    expect(screen.getByText('by Anna')).toBeTruthy();
    expect(screen.queryByLabelText(/Choose/)).toBeNull();
  });

  it('is in the form for a new Place too, first and optional, and an image chosen can be left out again', () => {
    const { container } = render(<PlaceForm action={async () => ({ error: null })} initial={{ point: null }} />);

    expect(container.querySelector('input')?.name).toBe('image');
    expect(screen.getByText('Optional. A photo or a sketch of the Place')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Author' })).toBeNull();

    const file = new File(['x'], 'sketch.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Choose an image'), { target: { files: [file] } });
    expect((screen.getByRole('textbox', { name: 'Author' }) as HTMLInputElement).required).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Do not use this image' }));
    expect(screen.queryByRole('textbox', { name: 'Author' })).toBeNull();
  });

  it('shows a Participant their own waiting image, marked, until they choose another', () => {
    renderForm(withImage, { waitingImage: { url: 'https://example.test/pending.jpg', author: 'Mikko' } });

    expect(screen.getByText('by Mikko')).toBeTruthy();
    expect(screen.queryByText('by Anna')).toBeNull();
    expect(screen.getByText('Your image, waiting for approval')).toBeTruthy();

    const file = new File(['x'], 'sketch.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Choose a new image'), { target: { files: [file] } });
    expect(screen.queryByText('Your image, waiting for approval')).toBeNull();
  });
});
