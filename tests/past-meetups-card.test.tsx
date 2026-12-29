// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PastMeetups, type PastMeetupControls } from '@/components/past-meetups';

afterEach(cleanup);

const MEETUPS = [
  { date: '2026-10-12', instagramUrl: 'https://www.instagram.com/p/abc123/' },
  { date: '2025-08-23', instagramUrl: null },
];

function controls(given: Partial<PastMeetupControls> = {}): PastMeetupControls {
  return { add: vi.fn(async () => ({ error: null })), remove: vi.fn(async () => null), today: '2026-12-29', ...given };
}

const button = (name: string) => screen.getByRole('button', { name });

function open(given?: Partial<PastMeetupControls>) {
  const all = controls(given);
  render(<PastMeetups pastMeetups={MEETUPS} controls={all} />);
  fireEvent.click(button('Edit Past meetups'));
  return all;
}

function type(date: string, link: string) {
  fireEvent.change(screen.getByLabelText('Date of a past meetup'), { target: { value: date } });
  fireEvent.change(screen.getByLabelText(/^Instagram link/), { target: { value: link } });
  fireEvent.click(button('Add meetup'));
}

describe('Past meetups on the Place card', () => {
  it('are only for reading without controls', () => {
    render(<PastMeetups pastMeetups={MEETUPS} />);

    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('show an Organizer one pencil, which opens the form and a bin on each date, until Done', () => {
    render(<PastMeetups pastMeetups={MEETUPS} controls={controls()} />);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Edit Past meetups']);

    fireEvent.click(button('Edit Past meetups'));

    expect(button('Delete 12 Oct 2026')).toBeTruthy();
    expect(button('Delete 23 Aug 2025')).toBeTruthy();
    const date = screen.getByLabelText('Date of a past meetup');
    expect(document.activeElement).toBe(date);
    expect(date.getAttribute('max')).toBe('2026-12-29');

    fireEvent.click(button('Done'));

    expect(screen.queryByLabelText('Date of a past meetup')).toBeNull();
    expect(document.activeElement).toBe(button('Edit Past meetups'));
  });

  it('can be started at a Place with none', () => {
    render(<PastMeetups pastMeetups={[]} controls={controls()} />);

    fireEvent.click(button('Edit Past meetups'));

    expect(button('Add meetup')).toBeTruthy();
  });

  it('are added with the date and the link typed, and the form stays open and empty', async () => {
    const { add } = open();

    type('2026-06-14', 'instagram.com/p/new');

    await waitFor(() => expect(add).toHaveBeenCalledOnce());
    expect(Object.fromEntries(vi.mocked(add).mock.calls[0]![1])).toEqual({
      date: '2026-06-14',
      'instagram-url': 'instagram.com/p/new',
    });
    await waitFor(() => expect((screen.getByLabelText('Date of a past meetup') as HTMLInputElement).value).toBe(''));
  });

  it('say why one was not added and keep what was typed', async () => {
    open({
      add: async (_previous, form) => ({
        error: 'Already recorded.',
        typed: { date: String(form.get('date')), instagramUrl: String(form.get('instagram-url')) },
      }),
    });

    type('2025-08-23', 'instagram.com/p/new');

    expect((await screen.findByRole('alert')).textContent).toBe('Already recorded.');
    expect((screen.getByLabelText('Date of a past meetup') as HTMLInputElement).value).toBe('2025-08-23');
    expect((screen.getByLabelText(/^Instagram link/) as HTMLInputElement).value).toBe('instagram.com/p/new');
  });

  it('are not deleted before the question is answered; Keep leaves them', () => {
    const { remove } = open();

    fireEvent.click(button('Delete 23 Aug 2025'));

    expect(screen.getByRole('group', { name: 'Delete the meetup on 23 Aug 2025?' })).toBeTruthy();
    expect(document.activeElement).toBe(button('Keep'));
    fireEvent.click(button('Keep'));
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(button('Delete 23 Aug 2025'));
    expect(remove).not.toHaveBeenCalled();
  });

  it('are deleted by their date once confirmed', async () => {
    const { remove } = open();

    fireEvent.click(button('Delete 23 Aug 2025'));
    fireEvent.click(button('Delete'));

    await waitFor(() => expect(screen.queryByRole('group')).toBeNull());
    expect(remove).toHaveBeenCalledExactlyOnceWith('2025-08-23');
  });

  it('say why one was not deleted, with the question still there', async () => {
    open({ remove: async () => 'Not allowed.' });

    fireEvent.click(button('Delete 23 Aug 2025'));
    fireEvent.click(button('Delete'));

    expect((await screen.findByRole('alert')).textContent).toBe('Not allowed.');
    expect(button('Keep')).toBeTruthy();
  });
});
