// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NOT_ALLOWED_TO_WRITE, refusedChangeText } from '@/app/(map)/current-person';
import { LoginToSee } from '@/app/(map)/places/[id]/login-to-see';

vi.mock('next/navigation', () => ({ usePathname: () => '/places/11111111-1111-4111-8111-111111111111' }));
// current-person reads the session through next/headers, which a test has no request for.
vi.mock('@/lib/supabase-server', () => ({}));

afterEach(cleanup);

describe('why a change to a Place was refused, from what the Place is now', () => {
  it('says the Place is gone when it can no longer be read, for example after it was rejected', () => {
    expect(refusedChangeText(null)).toBe('Your changes were not saved: this Place is no longer here. An Organizer may have rejected it.');
  });

  it('says only Organizers change approved Places when it was approved meanwhile', () => {
    expect(refusedChangeText({ status: 'approved' })).toBe(`Your changes were not saved. ${NOT_ALLOWED_TO_WRITE}`);
  });

  it('says the person cannot change it when it still waits', () => {
    expect(refusedChangeText({ status: 'pending' })).toBe('Your changes were not saved: you cannot change this Place.');
  });
});

describe('on a missing Place, someone signed out', () => {
  it('is offered to log in and come back to the same Place', () => {
    render(<LoginToSee />);

    expect(screen.getByRole('link', { name: 'Log in to see it' }).getAttribute('href')).toBe(
      '/login?next=%2Fplaces%2F11111111-1111-4111-8111-111111111111',
    );
  });
});
