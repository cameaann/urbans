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
      <PlacesMap places={places} />
    </main>
  );
}
