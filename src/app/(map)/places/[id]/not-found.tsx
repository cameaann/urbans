import Link from 'next/link';
import { PanelClose } from '@/components/panel-close';

// Shown in the panel, not as a full page: the map stays mounted in the shared
// layout and would otherwise cover the message.
export default function PlaceNotFound() {
  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Place not found</h1>
      <p>This Place is not on the map. It may not be approved yet, or the link may be wrong.</p>
      <p>
        <Link href="/">Show all Places on the map</Link>
      </p>
    </main>
  );
}
