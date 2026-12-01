import { redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import { canWritePlaces, currentPerson, NOT_ALLOWED_TO_WRITE } from '../../current-person';
import { addPlaceAction } from '../actions';
import { PlaceForm } from '../place-form';

export default async function NewPlacePage() {
  // Starting to write asks a reader to log in rather than showing a form that would fail.
  const person = await currentPerson();
  if (!person) redirect(loginPath('/places/new'));

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Add a Place</h1>
      {canWritePlaces(person) ? (
        <PlaceForm action={addPlaceAction} submitText="Add the Place" initial={{ name: '', point: null }} withDescription={false} />
      ) : (
        <p className="card-block panel-note">{NOT_ALLOWED_TO_WRITE}</p>
      )}
    </main>
  );
}
