import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { PlaceCard } from '@/components/place-card';
import { getPlace } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { canEditPlace, currentPerson, NOT_ALLOWED_TO_WRITE, NOT_SAVED_NOTICE } from '../../current-person';
import { setPlaceAttributeAction } from '../actions';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function PlacePage({ params, searchParams }: Props) {
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  // The Place is read as the signed-in person: an approved Place is the same for everyone,
  // and a pending one is found only by its author and Organizers (ADR-0009).
  const [place, person] = await Promise.all([getPlace(await sessionClient(), id), currentPerson()]);
  if (!place) notFound();
  const canEdit = canEditPlace(person, place);

  return (
    <main className="panel">
      <PanelClose />
      {notice === NOT_SAVED_NOTICE && (
        <p className="card-block panel-note form-error" role="alert">
          Your change was not saved. {NOT_ALLOWED_TO_WRITE}
        </p>
      )}
      <PlaceCard
        place={place}
        today={new Date()}
        setAttribute={canEdit ? setPlaceAttributeAction.bind(null, place.id) : undefined}
        editHref={canEdit ? `/places/${place.id}/edit` : undefined}
      />
      {place.status === 'pending' && person?.role === 'organizer' && (
        <Link href="/submissions" className="primary-button panel-action">
          Approve or reject in Submissions
        </Link>
      )}
    </main>
  );
}
