import { describe, expect, it } from 'vitest';
import { loginPath, pathAfterLogin } from '@/lib/login';

describe('where a person goes after logging in', () => {
  it('goes back to the page where they started a write action', () => {
    expect(pathAfterLogin('/places/3f1c?tab=edit')).toBe('/places/3f1c?tab=edit');
  });

  it.each([
    ['another site', 'https://example.com/'],
    ['another site without a scheme', '//example.com/'],
    ['another site behind a backslash', '/\\example.com/'],
    // Browsers drop tabs and newlines from a URL, which turns these into "//example.com/".
    ['another site behind a tab', '/\t/example.com/'],
    ['another site behind a newline', '/\n/example.com/'],
    ['something that is not a path', 'javascript:alert(1)'],
    ['nothing', null],
  ])('goes to the map instead of %s', (_what, next) => {
    expect(pathAfterLogin(next)).toBe('/');
  });

  it('asks to log in with the way back to the current page', () => {
    expect(pathAfterLogin(new URL(loginPath('/places/3f1c?tab=edit'), 'http://app').searchParams.get('next'))).toBe(
      '/places/3f1c?tab=edit',
    );
  });
});
