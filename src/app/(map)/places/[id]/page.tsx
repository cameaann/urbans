import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { PlaceCard } from '@/components/place-card';
import { getPlace } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';
import { canWritePlaces, currentPerson, NOT_ALLOWED_TO_WRITE, NOT_SAVED_NOTICE } from '../../current-person';
import { setPlaceAttributeAction } from '../actions';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function PlacePage({ params, searchParams }: Props) {
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  // The Place is read as a reader: the page shows the same to everyone. Who is signed in
  // decides only which controls it has.
  const [place, person] = await Promise.all([getPlace(readerClient(), id), currentPerson()]);
  if (!place) notFound();
  const canEdit = canWritePlaces(person);

  return (
    <main className="panel">
      <PanelClose />
      {notice === NOT_SAVED_NOTICE && (
        <p className="card-block panel-note form-error" role="alert">
          Your change was not saved. {NOT_ALLOWED_TO_WRITE}
        </p>
      )}
      <PlaceCard place={place} today={new Date()} setAttribute={canEdit ? setPlaceAttributeAction.bind(null, place.id) : undefined} />
      {canEdit && (
        <p className="panel-note">
          {/* It opens another page, so it is a link, drawn as a button. */}
          <Link href={`/places/${place.id}/edit`} className="panel-button">
            Edit Place
          </Link>
        </p>
      )}
    </main>
  );
}
