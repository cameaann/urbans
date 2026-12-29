import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { PlaceCard } from '@/components/place-card';
import { changedFields, type ChangedField } from '@/components/place-change';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SignedInPerson } from '@/lib/people';
import { formValuesOf, getPlace, helsinkiCalendarDate, imageOfPendingPlace, pendingEditBy, pendingImageBy, type Place, type PlaceImage } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { canEditPastMeetups, canEditPlace, currentPerson, editsAsSuggestion, IMAGE_NOT_SAVED_NOTICE, NOT_SAVED_NOTICE, refusedChangeText } from '../../current-person';
import { addPastMeetupAction, deletePastMeetupAction, setPlaceAttributeAction } from '../actions';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string }>;
};

export default async function PlacePage({ params, searchParams }: Props) {
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  // The Place is read as the signed-in person: an approved Place is the same for everyone,
  // and a pending one is found only by its author and Organizers (ADR-0009).
  const client = await sessionClient();
  const [place, person] = await Promise.all([getPlace(client, id), currentPerson()]);
  const notSaved = notice === NOT_SAVED_NOTICE;
  if (!place) {
    // A change from the card was refused and the Place is gone too: say so, not only "not found".
    if (notSaved) return <ChangeToGonePlace />;
    notFound();
  }
  const canEdit = canEditPlace(person);
  const today = new Date();
  const [suggestedFields, suggestedImage, imageWithPlace] = await Promise.all([
    ownSuggestedFields(client, person, place),
    ownSuggestedImage(client, person, place),
    imageSentWith(client, place),
  ]);

  return (
    <main className="panel">
      <PanelClose />
      {notSaved && (
        <p className="card-block panel-note form-error" role="alert">
          {refusedChangeText(place)}
        </p>
      )}
      {notice === IMAGE_NOT_SAVED_NOTICE && !imageWithPlace && !place.image && (
        <p className="card-block panel-note form-error" role="alert">
          The Place was added, but its image was not saved. Edit the Place to add the image again.
        </p>
      )}
      <PlaceCard
        place={{ ...place, image: imageWithPlace ?? place.image }}
        today={today}
        suggestedFields={suggestedFields}
        suggestedImage={suggestedImage}
        setAttribute={canEdit ? setPlaceAttributeAction.bind(null, place.id) : undefined}
        editHref={canEdit ? `/places/${place.id}/edit` : undefined}
        pastMeetupControls={
          canEditPastMeetups(person, place)
            ? {
                add: addPastMeetupAction.bind(null, place.id),
                remove: deletePastMeetupAction.bind(null, place.id),
                today: helsinkiCalendarDate(today),
              }
            : undefined
        }
      />
      {place.status === 'pending' && person?.role === 'organizer' && (
        <Link href="/submissions" className="primary-button panel-action">
          Approve or reject in Submissions
        </Link>
      )}
    </main>
  );
}

/**
 * What this Participant has suggested for the Place, to mark on its card. Only the marks hang
 * on it: if it cannot be read, the card still shows the Place.
 */
async function ownSuggestedFields(
  client: SupabaseClient,
  person: SignedInPerson | null,
  place: Place,
): Promise<ChangedField[]> {
  if (!person || !editsAsSuggestion(person, place)) return [];
  try {
    const change = await pendingEditBy(client, person.id, place.id);
    return change ? changedFields(formValuesOf(place), change) : [];
  } catch (error) {
    console.error('Could not read the change waiting for approval:', error);
    return [];
  }
}

/** The image this Participant has suggested for the Place; as ownSuggestedFields, only a mark hangs on it. */
async function ownSuggestedImage(
  client: SupabaseClient,
  person: SignedInPerson | null,
  place: Place,
): Promise<PlaceImage | null> {
  if (!person || !editsAsSuggestion(person, place)) return null;
  try {
    return await pendingImageBy(client, person.id, place.id);
  } catch (error) {
    console.error('Could not read the image waiting for approval:', error);
    return null;
  }
}

/** The image sent with a Place that waits: a part of it, so its author and Organizers see it on the card. */
async function imageSentWith(client: SupabaseClient, place: Place): Promise<PlaceImage | null> {
  if (place.status !== 'pending') return null;
  try {
    return await imageOfPendingPlace(client, place.id);
  } catch (error) {
    console.error('Could not read the image sent with the Place:', error);
    return null;
  }
}

function ChangeToGonePlace() {
  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Not saved</h1>
      <p className="card-block panel-note form-error" role="alert">
        {refusedChangeText(null)}
      </p>
      <p>
        <Link href="/">Show all Places on the map</Link>
      </p>
    </main>
  );
}
