'use client';

import Link from 'next/link';
import { useActionState, useRef, type RefObject } from 'react';
import type { Point } from '@/lib/place-library';
import type { MapSuggestion } from '@/lib/place-search';
import { PointFields } from '../point-picker';
import type { PlaceFormResult } from './actions';
import { addressHint, useLinkedAddress } from './linked-address';
import { PlaceImageField } from './place-image-field';
import { reduceFormImage } from './reduce-form-image';
import { typedFromForm } from './typed-form';

/** The form's state: the action's result, and how many times it was sent. */
type NewPlaceFormState = PlaceFormResult & { attempt: number };

/**
 * A field the form fills in for the person, such as the name of a place found by search.
 * It fills the field when it is empty, or still holds what the form put there before;
 * what the person typed stays.
 */
export function useFillIn(field: RefObject<HTMLInputElement | null>): (value: string | null) => void {
  const filledWith = useRef<string | null>(null);
  return (value) => {
    const input = field.current;
    if (!input || !value) return;
    if (input.value.trim() === '' || input.value === filledWith.current) {
      input.value = value;
      filledWith.current = value;
    }
  };
}

/** The error a Place form shows after a failed save, with a link to the Place already there. */
export function PlaceFormError({ result }: { result: PlaceFormResult }) {
  if (!result.error) return null;
  return (
    <p className="form-error" role="alert">
      {result.error}
      {result.existing && (
        <>
          {' '}
          <Link href={`/places/${result.existing.id}`}>Open it</Link>
        </>
      )}
    </p>
  );
}

/**
 * The form to add a Place: its image if there is one, where it is, its name and its address. The point is found by
 * searching or by clicking the map; people never type coordinates. The address and the
 * marker follow each other.
 */
export function PlaceForm({
  action,
  initial,
}: {
  action: (previous: PlaceFormResult, formData: FormData) => Promise<PlaceFormResult>;
  /** Empty, or with the point of a spot clicked on the map ("Add a Place here"). */
  initial: { point: Point | null };
}) {
  const [result, formAction, pending] = useActionState(async (previous: NewPlaceFormState, formData: FormData) => {
    const attempt = previous.attempt + 1;
    const refused = await reduceFormImage(formData);
    if (refused) return { error: refused, typed: typedFromForm(formData), attempt };
    return { ...(await action(previous, formData)), attempt };
  }, { error: null, attempt: 0 });
  // React empties a form's uncontrolled fields after each action, a failed one too; what
  // was typed comes back with the error and becomes the default again, so nothing is lost.
  const shown = result.typed ?? { name: '', address: '' };
  const nameField = useRef<HTMLInputElement>(null);
  const addressField = useRef<HTMLInputElement>(null);
  const fillName = useFillIn(nameField);
  const address = useLinkedAddress(addressField, { point: initial.point });

  const found = (suggestion: MapSuggestion) => {
    fillName(suggestion.name);
    address.onFound(suggestion);
  };

  return (
    <form action={formAction} className="card-block place-form">
      <PlaceFormError result={result} />
      {/* First, as on the card. A new one after each try: the file field is emptied, so the preview goes too. */}
      <PlaceImageField
        key={result.attempt}
        image={null}
        canRemove
        optional
        placeName="The new Place"
        typedAuthor={result.typed?.imageAuthor}
      />
      <PointFields initial={initial.point} onFound={found} onMoved={address.onMoved} />
      <label htmlFor="place-name">Name</label>
      <input ref={nameField} id="place-name" name="name" required autoComplete="off" defaultValue={shown.name} />
      <label htmlFor="place-address">Address</label>
      <input
        ref={addressField}
        id="place-address"
        name="address"
        required
        autoComplete="off"
        defaultValue={shown.address}
        onInput={address.onAddressInput}
        aria-describedby="place-address-hint"
      />
      <p id="place-address-hint" className="form-hint" aria-live="polite">
        {addressHint(address.status)}
      </p>
      <div className="form-actions">
        <button type="submit" disabled={pending || address.checking}>
          {pending ? 'Saving…' : 'Add the Place'}
        </button>
      </div>
    </form>
  );
}
