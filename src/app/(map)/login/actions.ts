'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { pathAfterLogin } from '@/lib/login';
import { readerClient, sessionClient } from '@/lib/supabase-server';

// Where to go after the emailed link. Kept in a cookie: the link in the email is built
// from the email template, so it cannot carry it. Opened in another browser, the link
// still logs in there, and the person goes to the map.
const NEXT_COOKIE = 'login-next';

/**
 * What the login form shows after asking for a link. Returned to the page rather than
 * put in the URL or a cookie, so the address stays out of logs, history, and the view
 * of whoever uses the browser next.
 */
export type LoginLinkResult = { status: 'idle' } | { status: 'sent'; email: string } | { status: 'error'; message: string };

/** Emails a login link. A new address gets an account at once: registration is open (ADR-0009). */
export async function sendLoginLink(_previous: LoginLinkResult, formData: FormData): Promise<LoginLinkResult> {
  const email = String(formData.get('email') ?? '').trim();
  const next = pathAfterLogin(String(formData.get('next') ?? ''));
  if (!email) return { status: 'error', message: 'Type your email address.' };

  // Sending the email needs no session, so the plain reader client is enough.
  const { error } = await readerClient().auth.signInWithOtp({ email });
  if (error) {
    console.error('Sending a login link failed:', error.message);
    return { status: 'error', message: 'The email could not be sent. Try again in a minute.' };
  }

  (await cookies()).set(NEXT_COOKIE, next, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 });
  return { status: 'sent', email };
}

/**
 * Signs in with the token from the emailed link. Runs on a button press, not when the
 * link is opened: mail scanners open links to check them, and that would use up the token.
 */
export async function confirmLogin(formData: FormData) {
  const tokenHash = String(formData.get('token_hash') ?? '');
  const { error } = await (await sessionClient()).auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error) redirect('/login?error=link');

  const cookieStore = await cookies();
  const next = pathAfterLogin(cookieStore.get(NEXT_COOKIE)?.value);
  cookieStore.delete(NEXT_COOKIE);
  redirect(next);
}

export async function logOut() {
  // Only this browser. The default, 'global', would also log the person out on their other devices.
  await (await sessionClient()).auth.signOut({ scope: 'local' });
  redirect('/');
}
