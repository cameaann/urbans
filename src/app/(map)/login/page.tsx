import { PanelClose } from '@/components/panel-close';
import { LoginForm } from './login-form';

type Props = { searchParams: Promise<{ next?: string; error?: string }> };

/** One form for both registering and logging in: a new address gets an account at once. */
export default async function LoginPage({ searchParams }: Props) {
  const { next = '/', error } = await searchParams;
  // The only error that comes in the URL: confirmLogin sends a used or expired link here.
  const linkError = error === 'link' ? 'That login link has expired or was already used. Ask for a new one below.' : null;

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Log in</h1>
      <LoginForm next={next} linkError={linkError} />
    </main>
  );
}
