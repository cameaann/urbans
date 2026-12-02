'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef, type RefObject } from 'react';
import { ATTRIBUTE_FIELDS, attributeFieldValue } from '@/components/place-card';
import type { PlaceAttributes, Point } from '@/lib/place-library';
import { addressAt, type MapSuggestion } from '@/lib/place-search';
import { PointFields } from '../point-picker';
import type { PlaceFormResult } from './actions';

type Props = {
  action: (previous: PlaceFormResult, formData: FormData) => Promise<PlaceFormResult>;
  submitText: string;
  /** Empty for a new Place (perhaps with a point from the map); the current values when editing one. */
  initial: {
    name: string;
    point: Point | null;
    address?: string | null;
    description?: string | null;
    /** Given when editing: the attributes then show, each to be changed or set back to "not known yet". */
    attributes?: PlaceAttributes;
  };
  /** A new Place starts with only a name, an address and a point; the description is added by editing. */
  withDescription: boolean;
  /** Where "Cancel" goes, leaving without saving; no "Cancel" without it. */
  cancelHref?: string;
};

/** How long the point has to stay put before its address is looked up, so a drag asks once. */
const ADDRESS_PAUSE_MS = 400;

/**
 * A field the form fills in for the person (the name or the address of a place found).
 * It fills the field when it is empty, or still holds what the form put there before;
 * what the person typed stays.
 */
function useFillIn(field: RefObject<HTMLInputElement | null>): (value: string | null) => void {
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

/**
 * The form to add a Place or edit its name, address, point and description. The point is
 * found by searching or by clicking the map; people never type coordinates. The address is
 * filled in from the place found or the point picked, and can be corrected.
 */
export function PlaceForm({ action, submitText, initial, withDescription, cancelHref }: Props) {
  const [result, formAction, pending] = useActionState(action, { error: null });
  // React empties a form's uncontrolled fields after each action, a failed one too; what
  // was typed comes back with the error and becomes the default again, so nothing is lost.
  const shown = result.typed ?? initial;
  // Only an edit shows the attributes: a new Place starts with all of them "not known yet".
  const shownAttributes = initial.attributes ? (result.typed?.attributes ?? initial.attributes) : null;
  const nameField = useRef<HTMLInputElement>(null);
  const addressField = useRef<HTMLInputElement>(null);
  const fillName = useFillIn(nameField);
  const fillAddress = useFillIn(addressField);

  // The address at a point picked on the map, asked for once the point stays put.
  const lookup = useRef<{ timer?: ReturnType<typeof setTimeout>; stop?: AbortController }>({});
  const lookUpAddress = (point: Point) => {
    clearTimeout(lookup.current.timer);
    lookup.current.stop?.abort();
    const stop = new AbortController();
    lookup.current = {
      stop,
      timer: setTimeout(() => {
        // If the search is not answering, the person types the address themselves.
        addressAt(point, { signal: stop.signal }).then(fillAddress, () => {});
      }, ADDRESS_PAUSE_MS),
    };
  };
  useEffect(() => {
    // Opened at a spot clicked on the map, or editing a Place with no address yet:
    // the point is known, so its address can be found at once.
    if (initial.point && !initial.address) lookUpAddress(initial.point);
    return () => {
      clearTimeout(lookup.current.timer);
      lookup.current.stop?.abort();
    };
    // Only when the form opens: later points come from the map or the search.
  }, []);

  const found = (suggestion: MapSuggestion) => {
    // The search answer already carries the address; a lookup still waiting is out of date.
    clearTimeout(lookup.current.timer);
    lookup.current.stop?.abort();
    fillName(suggestion.name);
    fillAddress(suggestion.address);
  };

  return (
    <form action={formAction} className="card-block place-form">
      {result.error && (
        <p className="form-error" role="alert">
          {result.error}
          {result.existing && (
            <>
              {' '}
              <Link href={`/places/${result.existing.id}`}>Open it</Link>
            </>
          )}
        </p>
      )}
      <PointFields initial={initial.point} onFound={found} onMoved={lookUpAddress} />
      <label htmlFor="place-name">Name</label>
      <input ref={nameField} id="place-name" name="name" required autoComplete="off" defaultValue={shown.name} />
      <label htmlFor="place-address">Address</label>
      <input
        ref={addressField}
        id="place-address"
        name="address"
        required
        autoComplete="off"
        defaultValue={shown.address ?? ''}
        aria-describedby="place-address-hint"
      />
      <p id="place-address-hint" className="form-hint">
        Street and number, postcode and city. Filled in from the map; correct it if it is wrong.
      </p>
      {shownAttributes && (
        // All five attributes, each with "Not known yet" too: where a known value is changed.
        <fieldset className="attribute-fields">
          <legend>Attributes</legend>
          {ATTRIBUTE_FIELDS.map((field) => (
            <fieldset key={field.attribute} className="attribute-field">
              <legend>{field.name}</legend>
              {field.choices.map((choice) => (
                <label key={choice.value} className="attribute-option">
                  <input
                    type="radio"
                    name={field.attribute}
                    value={choice.value}
                    defaultChecked={attributeFieldValue(shownAttributes, field.attribute) === choice.value}
                  />
                  {choice.shown}
                </label>
              ))}
            </fieldset>
          ))}
        </fieldset>
      )}
      {withDescription && (
        <>
          <label htmlFor="place-description">Description</label>
          <textarea
            id="place-description"
            name="description"
            rows={4}
            defaultValue={shown.description ?? ''}
            aria-describedby="place-description-hint"
          />
          <p id="place-description-hint" className="form-hint">
            What the attributes don&apos;t say: light, view, wind.
          </p>
        </>
      )}
      <div className="form-actions">
        {cancelHref && (
          // Leaves without saving: it only opens another page, so it is a link drawn as a button.
          <Link href={cancelHref} className="secondary-button">
            Cancel
          </Link>
        )}
        <button type="submit" disabled={pending}>
          {pending ? 'Saving…' : submitText}
        </button>
      </div>
    </form>
  );
}
