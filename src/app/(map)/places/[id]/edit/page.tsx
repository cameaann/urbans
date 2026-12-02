import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import { getPlace } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';
import { canWritePlaces, currentPerson, NOT_ALLOWED_TO_WRITE } from '../../../current-person';
import { editPlaceAction } from '../../actions';
import { PlaceForm } from '../../place-form';

export default async function EditPlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [place, person] = await Promise.all([getPlace(readerClient(), id), currentPerson()]);
  if (!place) notFound();
  if (!person) redirect(loginPath(`/places/${id}/edit`));

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Edit {place.name}</h1>
      {canWritePlaces(person) ? (
        <PlaceForm
          action={editPlaceAction.bind(null, place.id, {
            name: place.name,
            address: place.address,
            description: place.description,
            latitude: place.point.latitude,
            longitude: place.point.longitude,
            attributes: place.attributes,
          })}
          submitText="Save"
          initial={{
            name: place.name,
            point: place.point,
            address: place.address,
            description: place.description,
            attributes: place.attributes,
          }}
          withDescription
          cancelHref={`/places/${place.id}`}
        />
      ) : (
        <>
          <p className="card-block panel-note">{NOT_ALLOWED_TO_WRITE}</p>
          <p className="panel-note">
            <Link href={`/places/${place.id}`}>Back to the Place</Link>
          </p>
        </>
      )}
    </main>
  );
}
