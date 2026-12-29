import { notFound, redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import { formValuesOf, getPlace, imageOfPendingPlace, pendingEditBy, pendingImageBy, withChange } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { canRemovePlaceImage, currentPerson, editsAsSuggestion } from '../../../current-person';
import { editPlaceAction } from '../../actions';
import { EditPlaceForm } from './edit-place-form';

export default async function EditPlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await sessionClient();
  const [place, person] = await Promise.all([getPlace(client, id), currentPerson()]);
  // Login first: a pending Place is found only by its author and Organizers, so for someone
  // signed out it would look like no Place at all.
  if (!person) redirect(loginPath(`/places/${id}/edit`));
  if (!place) notFound();
  const asSuggestion = editsAsSuggestion(person, place);
  // A Participant goes on from what they already suggested, not from the values now.
  const [waiting, waitingImage, imageWithPlace] = await Promise.all([
    asSuggestion ? pendingEditBy(client, person.id, place.id) : null,
    asSuggestion ? pendingImageBy(client, person.id, place.id) : null,
    // The image sent with a Place that waits is part of it, so it shows as the Place's own.
    place.status === 'pending' ? imageOfPendingPlace(client, place.id) : null,
  ]);
  const shown = { ...(waiting ? withChange(place, waiting) : place), image: imageWithPlace ?? place.image };

  return (
    <main className="panel">
      <PanelClose />
      {/* The form looks like the card, so its name is a field, not a heading; this one is for screen readers. */}
      <h1 className="visually-hidden">Edit {place.name}</h1>
      <EditPlaceForm
        place={shown}
        action={editPlaceAction.bind(null, place.id, formValuesOf(shown))}
        cancelHref={`/places/${place.id}`}
        waitingImage={waitingImage}
        canRemoveImage={canRemovePlaceImage(person)}
        imageNeedsAddress={asSuggestion && place.address === null}
        asSuggestion={asSuggestion}
      />
    </main>
  );
}
