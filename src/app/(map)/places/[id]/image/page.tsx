import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import { getPlace } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { canChangePlaceImage, currentPerson, ONLY_ORGANIZERS_CHANGE_IMAGES } from '../../../current-person';
import { removePlaceImageAction, setPlaceImageAction } from '../../image-actions';
import { PlaceImageForm } from './place-image-form';

/** Adding, replacing or removing the image of a Place (issue #11). Organizers only for now. */
export default async function PlaceImagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [place, person] = await Promise.all([getPlace(await sessionClient(), id), currentPerson()]);
  // Login first: a pending Place is found only by its author and Organizers.
  if (!person) redirect(loginPath(`/places/${id}/image`));
  if (!place) notFound();

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">{place.image ? 'Change the image' : 'Add an image'}</h1>
      <p className="panel-subheading">{place.name}</p>
      {canChangePlaceImage(person) ? (
        <PlaceImageForm
          placeName={place.name}
          image={place.image}
          setAction={setPlaceImageAction.bind(null, place.id)}
          removeAction={removePlaceImageAction.bind(null, place.id)}
          cancelHref={`/places/${place.id}`}
        />
      ) : (
        <>
          <p className="card-block panel-note">{ONLY_ORGANIZERS_CHANGE_IMAGES}</p>
          <p className="panel-note">
            <Link href={`/places/${place.id}`}>Back to the Place</Link>
          </p>
        </>
      )}
    </main>
  );
}
