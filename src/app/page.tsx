import Link from 'next/link';
import { listPlacesForMap } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';
import { PlacesMap } from './places-map';

// Places change in the database, so the map page is rendered per request.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const places = await listPlacesForMap(readerClient());
  return (
    <main>
      <h1 className="visually-hidden">Places</h1>
      {/* The keyboard and screen-reader way to every Place; it shows itself when focused. */}
      <nav aria-label="Places" className="place-list">
        <ul>
          {places.map((place) => (
            <li key={place.id}>
              <Link href={`/places/${place.id}`}>{place.name}</Link>
            </li>
          ))}
        </ul>
      </nav>
      <PlacesMap places={places} />
    </main>
  );
}
