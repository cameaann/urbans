import Link from 'next/link';
import { PanelClose } from '@/components/panel-close';
import { currentPerson } from '../../current-person';
import { LoginToSee } from './login-to-see';

// Shown in the panel, not as a full page: the map stays mounted in the shared
// layout and would otherwise cover the message.
export default async function PlaceNotFound() {
  // A pending Place is hidden from everyone but its author and Organizers, so someone signed
  // out may be its author: offer to log in rather than only saying there is none.
  const person = await currentPerson();
  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Place not found</h1>
      <p>This Place is not on the map. It may not be approved yet, or the link may be wrong.</p>
      {!person && <LoginToSee />}
      <p>
        <Link href="/">Show all Places on the map</Link>
      </p>
    </main>
  );
}
