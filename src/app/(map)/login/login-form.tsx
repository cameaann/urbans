'use client';

import { useActionState, useState } from 'react';
import { sendLoginLink, type LoginLinkResult } from './actions';

/**
 * The email form, and the "we sent a link" message after it. The message lives only in
 * this page's memory: a reload shows the form again.
 */
export function LoginForm({ next, linkError }: { next: string; linkError: string | null }) {
  const [result, formAction, pending] = useActionState(sendLoginLink, { status: 'idle' } as LoginLinkResult);
  // The result the person chose to ask again after, so the form shows again until the next one.
  const [askedAgainAfter, setAskedAgainAfter] = useState<LoginLinkResult | null>(null);

  if (result.status === 'sent' && askedAgainAfter !== result) {
    return (
      <div className="card-block login-block" role="status">
        <p>
          We sent a login link to <strong>{result.email}</strong>. Open it to log in.
        </p>
        <p className="login-hint">It works once, for one hour. No email? Check spam, or ask again.</p>
        <button type="button" onClick={() => setAskedAgainAfter(result)}>
          Ask for a new link
        </button>
      </div>
    );
  }

  const errorText = result.status === 'error' ? result.message : linkError;
  return (
    <form action={formAction} className="card-block login-block">
      <p>
        Logging in lets you add and edit Places. New here? The same email registers you; no one needs to approve it.
      </p>
      {errorText && (
        <p className="form-error" role="alert">
          {errorText}
        </p>
      )}
      <label htmlFor="email">Email</label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={result.status === 'sent' ? result.email : undefined}
      />
      <input type="hidden" name="next" value={next} />
      <button type="submit" disabled={pending}>
        {pending ? 'Sending…' : 'Email me a login link'}
      </button>
    </form>
  );
}
