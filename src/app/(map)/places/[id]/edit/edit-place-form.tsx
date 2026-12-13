'use client';

import Link from 'next/link';
import { useActionState, useRef } from 'react';
import { Icon } from '@/components/icons';
import { INDOOR_OUTDOOR_FIELD, TILE_FIELDS, attributeFieldValue, type AttributeField } from '@/components/place-card';
import type { Place, PlaceAttributes } from '@/lib/place-library';
import { PointFields } from '../../../point-picker';
import type { PlaceFormResult } from '../../actions';
import { addressHint, useLinkedAddress } from '../../linked-address';
import { PlaceFormError } from '../../place-form';

/**
 * Editing a Place, laid out like its card so it is clear what changes where: the image
 * slot, the name, the address, indoor or outdoor, the description, and the same four tiles,
 * each with Yes, No and "not known yet". The map cannot move the Place here: a stray click must
 * not change it. Its point moves only to the address typed, once that is found on the map.
 */
export function EditPlaceForm({
  place,
  action,
  cancelHref,
}: {
  place: Place;
  action: (previous: PlaceFormResult, formData: FormData) => Promise<PlaceFormResult>;
  cancelHref: string;
}) {
  const [result, formAction, pending] = useActionState(action, { error: null });
  // React empties a form's uncontrolled fields after each action, a failed one too; what
  // was typed comes back with the error and becomes the default again, so nothing is lost.
  const shown = result.typed ?? { name: place.name, address: place.address ?? '', description: place.description };
  const attributes = result.typed?.attributes ?? place.attributes;
  const addressField = useRef<HTMLInputElement>(null);
  const address = useLinkedAddress(addressField, { point: place.point, address: place.address });

  return (
    <form action={formAction} className="place-card place-card-form">
      <PlaceFormError result={result} />
      <div className="card-block place-intro">
        <div className="place-image place-image-empty">
          <span className="round-icon">
            <Icon name="camera" size={20} />
          </span>
          <span>No image yet</span>
        </div>
        <label htmlFor="place-name" className="visually-hidden">
          Name
        </label>
        <input
          id="place-name"
          name="name"
          className="place-title-input"
          required
          autoComplete="off"
          defaultValue={shown.name}
        />
        <label htmlFor="place-address" className="visually-hidden">
          Address
        </label>
        <input
          ref={addressField}
          id="place-address"
          name="address"
          className="place-address-input"
          required
          autoComplete="off"
          placeholder="Street and number, postcode and city"
          defaultValue={shown.address}
          onInput={address.onAddressInput}
          aria-describedby="place-address-hint"
        />
        <p id="place-address-hint" className="form-hint place-address-hint" aria-live="polite">
          {addressHint(address.status, { editing: true })}
        </p>
        <Choices field={INDOOR_OUTDOOR_FIELD} attributes={attributes} className="place-kind-choices" />
        <label htmlFor="place-description" className="visually-hidden">
          Description
        </label>
        <textarea
          id="place-description"
          name="description"
          className="description-input"
          rows={3}
          placeholder="What the attributes don't say: light, view, wind."
          defaultValue={shown.description ?? ''}
        />
      </div>

      <ul className="tiles" aria-label="Place attributes">
        {TILE_FIELDS.map((field) => (
          <li key={field.attribute} className="tile tile-edit">
            {field.icon && <Icon name={field.icon} />}
            <span className="tile-name">{field.name}</span>
            <Choices field={field} attributes={attributes} className="tile-choices" />
          </li>
        ))}
      </ul>

      {/* The point goes with the form; here it moves only with the address typed. */}
      <PointFields initial={place.point} editing />

      <div className="form-actions">
        {/* Leaves without saving: it only opens another page, so it is a link drawn as a button. */}
        <Link href={cancelHref} className="secondary-button">
          Cancel
        </Link>
        <button type="submit" disabled={pending || address.checking}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

/**
 * One attribute's choices as a row of small buttons, one of them pressed: radio buttons
 * underneath, so the keyboard moves between them with the arrow keys.
 */
function Choices({ field, attributes, className }: { field: AttributeField; attributes: PlaceAttributes; className: string }) {
  const current = attributeFieldValue(attributes, field.attribute);
  return (
    <div role="group" aria-label={field.name} className={`choice-chips ${className}`}>
      {field.choices.map((choice) => (
        <label key={choice.value} className="choice-chip">
          <input
            type="radio"
            name={field.attribute}
            value={choice.value}
            defaultChecked={choice.value === current}
            aria-label={choice.spoken}
          />
          <span aria-hidden="true">{choice.shown}</span>
        </label>
      ))}
    </div>
  );
}
