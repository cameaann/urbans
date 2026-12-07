import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReactNode } from 'react';
import { listPlacesForMap, listSubmissions } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { Account } from './account';
import { canAddPlaces, currentPerson } from './current-person';
import { PlacesMap } from './places-map';
import { PointPickerProvider } from './point-picker';

// Places change in the database, so the map is rendered per request.
export const dynamic = 'force-dynamic';

/**
 * How many submissions wait for approval: all of them for an Organizer, one's own for a
 * Participant. Only the Submissions button depends on it, so if it cannot be read the page
 * still renders, without the button.
 */
async function waitingCount(client: SupabaseClient): Promise<number> {
  try {
    return (await listSubmissions(client)).length;
  } catch (error) {
    console.error('Could not count the submissions waiting for approval:', error);
    return 0;
  }
}

// The map is shared by the home page and every Place page, so it stays in place
// while the reader moves between Places; the page shows beside it as a panel.
export default async function MapLayout({ children }: { children: ReactNode }) {
  // Read as the signed-in person: approved Places are the same for everyone, and a pending
  // Place shows only to its author and Organizers (ADR-0009).
  const client = await sessionClient();
  const [places, person] = await Promise.all([listPlacesForMap(client), currentPerson()]);
  const waiting = person ? await waitingCount(client) : 0;
  return (
    <PointPickerProvider>
      <div className="map-layout">
        {/* The keyboard and screen-reader way to every Place; it shows itself when focused. */}
        <nav aria-label="Places" className="place-list">
          <ul>
            {places.map((place) => (
              <li key={place.id}>
                <Link href={`/places/${place.id}`}>
                  {place.name}
                  {place.status === 'pending' && ' (waiting for approval)'}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <PlacesMap places={places} canAddPlaces={canAddPlaces(person)} />
        <div className="map-controls">
          <Account person={person} />
          {canAddPlaces(person) && (
            <Link href="/places/new" className="map-button">
              Add a Place
            </Link>
          )}
          {/* Only when something waits: for an Organizer to handle, or a Participant's own. */}
          {waiting > 0 && (
            <Link href="/submissions" className="map-button">
              Submissions
              {person?.role === 'organizer' && (
                <>
                  <span className="count-badge" aria-hidden="true">
                    {waiting}
                  </span>
                  <span className="visually-hidden">: {waiting} waiting for approval</span>
                </>
              )}
            </Link>
          )}
        </div>
        {children}
      </div>
    </PointPickerProvider>
  );
}
