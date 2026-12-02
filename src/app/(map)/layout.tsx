import Link from 'next/link';
import type { ReactNode } from 'react';
import { listPlacesForMap } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';
import { Account } from './account';
import { canAddPlaces, currentPerson } from './current-person';
import { PlacesMap } from './places-map';
import { PointPickerProvider } from './point-picker';

// Places change in the database, so the map is rendered per request.
export const dynamic = 'force-dynamic';

// The map is shared by the home page and every Place page, so it stays in place
// while the reader moves between Places; the page shows beside it as a panel.
export default async function MapLayout({ children }: { children: ReactNode }) {
  // Reading never depends on who is signed in; the session only decides the controls shown.
  const [places, person] = await Promise.all([listPlacesForMap(readerClient()), currentPerson()]);
  return (
    <PointPickerProvider>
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
        <PlacesMap places={places} canAddPlaces={canAddPlaces(person)} />
        <div className="map-controls">
          <Account person={person} />
          {canAddPlaces(person) && (
            <>
              <Link href="/places/new" className="map-button">
                Add a Place
              </Link>
              {/* All submissions for an Organizer to handle; a Participant's own, waiting. */}
              <Link href="/submissions" className="map-button">
                Submissions
              </Link>
            </>
          )}
        </div>
        {children}
      </div>
    </PointPickerProvider>
  );
}
