import { PanelClose } from '@/components/panel-close';
import { confirmLogin } from '../../login/actions';

type Props = { searchParams: Promise<{ token_hash?: string }> };

/** The page the emailed login link opens. Logging in waits for the button; see confirmLogin. */
export default async function ConfirmLoginPage({ searchParams }: Props) {
  const { token_hash: tokenHash = '' } = await searchParams;

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Log in</h1>
      <form action={confirmLogin} className="card-block login-block">
        <p>One more step: press the button to finish logging in.</p>
        <input type="hidden" name="token_hash" value={tokenHash} />
        <button type="submit">Log in to Helsinki Urban Sketchers</button>
      </form>
    </main>
  );
}
