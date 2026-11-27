import Link from 'next/link';
import type { ReactNode } from 'react';
import { listPlacesForMap } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';
import { PlacesMap } from './places-map';

// Places change in the database, so the map is rendered per request.
export const dynamic = 'force-dynamic';

// The map is shared by the home page and every Place page, so it stays in place
// while the reader moves between Places; the page shows beside it as a panel.
export default async function MapLayout({ children }: { children: ReactNode }) {
  const places = await listPlacesForMap(readerClient());
  return (
    <div className="map-layout">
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
      {children}
    </div>
  );
}
