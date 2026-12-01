import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { PlaceCard } from '@/components/place-card';
import { getPlace } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';
import { canWritePlaces, currentPerson } from '../../current-person';
import { setPlaceAttributeAction } from '../actions';

export default async function PlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The Place is read as a reader: the page shows the same to everyone. Who is signed in
  // decides only which controls it has.
  const [place, person] = await Promise.all([getPlace(readerClient(), id), currentPerson()]);
  if (!place) notFound();
  const canEdit = canWritePlaces(person);

  return (
    <main className="panel">
      <PanelClose />
      <PlaceCard place={place} today={new Date()} setAttribute={canEdit ? setPlaceAttributeAction.bind(null, place.id) : undefined} />
      {canEdit && (
        <p className="panel-note">
          <Link href={`/places/${place.id}/edit`}>Edit name, point or description</Link>
        </p>
      )}
    </main>
  );
}
