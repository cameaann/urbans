import Link from 'next/link';

// Shown in the panel, not as a full page: the map stays mounted in the shared
// layout and would otherwise cover the message.
export default function PlaceNotFound() {
  return (
    <main className="panel">
      <Link href="/" className="panel-close" aria-label="Close and show the map">
        ×
      </Link>
      <h1 className="panel-heading">Place not found</h1>
      <p>This Place is not on the map. It may not be approved yet, or the link may be wrong.</p>
      <p>
        <Link href="/">Show all Places on the map</Link>
      </p>
    </main>
  );
}
