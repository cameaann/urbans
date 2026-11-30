import { cookies } from 'next/headers';
import { PanelClose } from '@/components/panel-close';
import { SENT_TO_COOKIE } from '@/lib/login';
import { sendLoginLink } from './actions';

const ERRORS: Record<string, string> = {
  email: 'Type your email address.',
  send: 'The email could not be sent. Try again in a minute.',
  link: 'That login link has expired or was already used. Ask for a new one below.',
};

type Props = { searchParams: Promise<{ next?: string; sent?: string; error?: string }> };

/** One form for both registering and logging in: a new address gets an account at once. */
export default async function LoginPage({ searchParams }: Props) {
  const { next = '/', sent, error } = await searchParams;
  // Only the keys written above: `error` comes from the URL, and "constructor" or
  // "toString" would otherwise find functions on Object.prototype.
  const errorText = error && Object.hasOwn(ERRORS, error) ? ERRORS[error] : null;
  const sentTo = (await cookies()).get(SENT_TO_COOKIE)?.value;

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Log in</h1>
      {sent ? (
        <div className="card-block login-block" role="status">
          <p>
            {sentTo ? (
              <>
                We sent a login link to <strong>{sentTo}</strong>.
              </>
            ) : (
              'We sent you a login link.'
            )}{' '}
            Open it on this device to log in.
          </p>
          <p className="login-hint">It works once, for one hour. No email? Check spam, or ask again.</p>
        </div>
      ) : (
        <form action={sendLoginLink} className="card-block login-block">
          <p>
            Logging in lets you add and edit Places. New here? The same email registers you; no one needs to approve
            it.
          </p>
          {errorText && (
            <p className="form-error" role="alert">
              {errorText}
            </p>
          )}
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
          <input type="hidden" name="next" value={next} />
          <button type="submit">Email me a login link</button>
        </form>
      )}
    </main>
  );
}
