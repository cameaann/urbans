import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import { getPlace } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { canEditPlace, currentPerson, NOT_ALLOWED_TO_WRITE } from '../../../current-person';
import { editPlaceAction } from '../../actions';
import { EditPlaceForm } from './edit-place-form';

export default async function EditPlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [place, person] = await Promise.all([getPlace(await sessionClient(), id), currentPerson()]);
  if (!place) notFound();
  if (!person) redirect(loginPath(`/places/${id}/edit`));

  return (
    <main className="panel">
      <PanelClose />
      {/* The form looks like the card, so its name is a field, not a heading; this one is for screen readers. */}
      <h1 className="visually-hidden">Edit {place.name}</h1>
      {canEditPlace(person, place) ? (
        <EditPlaceForm
          place={place}
          action={editPlaceAction.bind(null, place.id, {
            name: place.name,
            address: place.address,
            description: place.description,
            latitude: place.point.latitude,
            longitude: place.point.longitude,
            attributes: place.attributes,
          })}
          cancelHref={`/places/${place.id}`}
        />
      ) : (
        <>
          {/* An Organizer can see a pending Place but does not edit it: they approve or reject it. */}
          {place.status === 'pending' ? (
            <p className="card-block panel-note">
              This Place waits for approval. <Link href="/submissions">Approve or reject it in Submissions</Link>.
            </p>
          ) : (
            <p className="card-block panel-note">{NOT_ALLOWED_TO_WRITE}</p>
          )}
          <p className="panel-note">
            <Link href={`/places/${place.id}`}>Back to the Place</Link>
          </p>
        </>
      )}
    </main>
  );
}
