import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { PlaceCard } from '@/components/place-card';
import { getPlace } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { canChangePlaceImage, canEditPlace, currentPerson, NOT_SAVED_NOTICE, refusedChangeText } from '../../current-person';
import { setPlaceAttributeAction } from '../actions';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string }>;
};

export default async function PlacePage({ params, searchParams }: Props) {
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  // The Place is read as the signed-in person: an approved Place is the same for everyone,
  // and a pending one is found only by its author and Organizers (ADR-0009).
  const [place, person] = await Promise.all([getPlace(await sessionClient(), id), currentPerson()]);
  const notSaved = notice === NOT_SAVED_NOTICE;
  if (!place) {
    // A change from the card was refused and the Place is gone too: say so, not only "not found".
    if (notSaved) return <ChangeToGonePlace />;
    notFound();
  }
  const canEdit = canEditPlace(person, place);

  return (
    <main className="panel">
      <PanelClose />
      {notSaved && (
        // Why, from the Place as it is now: approved meanwhile, or still pending.
        <p className="card-block panel-note form-error" role="alert">
          {refusedChangeText(place)}
        </p>
      )}
      <PlaceCard
        place={place}
        today={new Date()}
        setAttribute={canEdit ? setPlaceAttributeAction.bind(null, place.id) : undefined}
        editHref={canEdit ? `/places/${place.id}/edit` : undefined}
        imageHref={canChangePlaceImage(person) ? `/places/${place.id}/image` : undefined}
      />
      {place.status === 'pending' && person?.role === 'organizer' && (
        <Link href="/submissions" className="primary-button panel-action">
          Approve or reject in Submissions
        </Link>
      )}
    </main>
  );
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
