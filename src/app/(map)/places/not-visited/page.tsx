import Link from 'next/link';
import { listPlacesNotVisitedForAWhile, pastMeetupsText } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';

/** For Organizers picking where to go next: Places the club has not sketched at for a while. */
export default async function NotVisitedPage() {
  const places = await listPlacesNotVisitedForAWhile(readerClient());

  return (
    <main className="panel">
      <Link href="/" className="panel-close" aria-label="Close and show the map">
        ×
      </Link>
      <h1 className="panel-heading">Not visited for a while</h1>
      <p className="past-meetup-history-meta">Places the club has never sketched at come first, then those visited longest ago.</p>
      <ol className="past-meetup-history">
        {places.map((place) => (
          <li key={place.id}>
            <Link href={`/places/${place.id}`}>{place.name}</Link>
            <p className="past-meetup-history-meta">{pastMeetupsText(place.pastMeetupCount, place.lastPastMeetupOn)}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
