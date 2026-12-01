'use client';

import { useActionState } from 'react';
import { PointFields, type Point } from '../point-picker';
import type { PlaceFormResult } from './actions';

type Props = {
  action: (previous: PlaceFormResult, formData: FormData) => Promise<PlaceFormResult>;
  submitText: string;
  /** Empty for a new Place; the current values when editing one. */
  initial: { name: string; point: Point | null; description?: string | null };
  /** A new Place starts with only a name and a point; the description is added by editing. */
  withDescription: boolean;
};

/** The form to add a Place or edit its name, point and description. The point is picked on the map. */
export function PlaceForm({ action, submitText, initial, withDescription }: Props) {
  const [result, formAction, pending] = useActionState(action, { error: null });
  // React empties a form's uncontrolled fields after each action, a failed one too; what
  // was typed comes back with the error and becomes the default again, so nothing is lost.
  const shown = result.typed ?? initial;
  return (
    <form action={formAction} className="card-block place-form">
      {result.error && (
        <p className="form-error" role="alert">
          {result.error}
        </p>
      )}
      <label htmlFor="place-name">Name</label>
      <input id="place-name" name="name" required autoComplete="off" defaultValue={shown.name} />
      <PointFields initial={initial.point} />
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
      <button type="submit" disabled={pending}>
        {pending ? 'Saving…' : submitText}
      </button>
    </form>
  );
}
