'use client';

import Link from 'next/link';
import { useActionState, useRef } from 'react';
import type { Point } from '@/lib/place-library';
import type { MapSuggestion } from '@/lib/place-search';
import { PointFields } from '../point-picker';
import type { PlaceFormResult } from './actions';

type Props = {
  action: (previous: PlaceFormResult, formData: FormData) => Promise<PlaceFormResult>;
  submitText: string;
  /** Empty for a new Place; the current values when editing one. */
  initial: { name: string; point: Point | null; description?: string | null };
  /** A new Place starts with only a name and a point; the description is added by editing. */
  withDescription: boolean;
  /** Where "Cancel" goes, leaving without saving; no "Cancel" without it. */
  cancelHref?: string;
};

/**
 * The form to add a Place or edit its name, point and description. The point is found by
 * searching or by clicking the map; people never type coordinates.
 */
export function PlaceForm({ action, submitText, initial, withDescription, cancelHref }: Props) {
  const [result, formAction, pending] = useActionState(action, { error: null });
  // React empties a form's uncontrolled fields after each action, a failed one too; what
  // was typed comes back with the error and becomes the default again, so nothing is lost.
  const shown = result.typed ?? initial;
  const nameField = useRef<HTMLInputElement>(null);
  // The name the last search put in the Name field, if it is still there untouched.
  const nameFromSearch = useRef<string | null>(null);
  // A place found by search gives its name to the Name field when the field is empty or
  // holds the name an earlier search gave; a name the person typed stays.
  const takeFoundName = (found: MapSuggestion) => {
    const field = nameField.current;
    if (!field) return;
    if (field.value.trim() === '' || field.value === nameFromSearch.current) {
      field.value = found.name;
      nameFromSearch.current = found.name;
    }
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
      <PointFields initial={initial.point} onFound={takeFoundName} />
      <label htmlFor="place-name">Name</label>
      <input ref={nameField} id="place-name" name="name" required autoComplete="off" defaultValue={shown.name} />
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
