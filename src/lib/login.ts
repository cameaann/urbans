/**
 * Login is asked for only when someone starts a write action (reading needs none).
 * A write action sends a person who is not signed in to loginPath(the page they are on),
 * and after the emailed link they come back there.
 */

/**
 * The cookie holding the address a login link went to, for the "we sent a link" message.
 * Not in the URL: that would put the address into server logs and browser history.
 */
export const SENT_TO_COOKIE = 'login-sent-to';

/** The login page, set to bring the person back to `from` afterwards. */
export function loginPath(from: string): string {
  return `/login?next=${encodeURIComponent(from)}`;
}

/**
 * Where to send a person once they are logged in. The value comes from a URL anyone
 * can write, so only a path inside this app is kept; anything else goes to the map.
 */
export function pathAfterLogin(next: string | null | undefined): string {
  if (!next || !next.startsWith('/')) return '/';
  // Read it the way a browser will: "//host", "/\host" and "/<tab>/host" all mean another
  // site, and checking the text by hand misses some of them. A stand-in origin shows whether
  // the value stayed on this app; what goes back is the path that URL parsing produced.
  const here = 'http://this-app.invalid';
  const url = new URL(next, here);
  if (url.origin !== here) return '/';
  return url.pathname + url.search + url.hash;
}
