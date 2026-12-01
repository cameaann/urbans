import { redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import { newPlacePath, pointFromLink } from '@/lib/point-link';
import { canWritePlaces, currentPerson, NOT_ALLOWED_TO_WRITE } from '../../current-person';
import { addPlaceAction } from '../actions';
import { PlaceForm } from '../place-form';

type Props = { searchParams: Promise<{ lat?: string; lng?: string }> };

/** Adding a Place. Opened from "Add a Place here" on the map, it starts at that spot. */
export default async function NewPlacePage({ searchParams }: Props) {
  const { lat, lng } = await searchParams;
  const point = pointFromLink(lat, lng);
  // Starting to write asks a reader to log in rather than showing a form that would fail,
  // and brings them back to the same spot.
  const person = await currentPerson();
  if (!person) redirect(loginPath(point ? newPlacePath(point) : '/places/new'));

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Add a Place</h1>
      {canWritePlaces(person) ? (
        <PlaceForm action={addPlaceAction} submitText="Add the Place" initial={{ name: '', point }} withDescription={false} />
      ) : (
        <p className="card-block panel-note">{NOT_ALLOWED_TO_WRITE}</p>
      )}
    </main>
  );
}
