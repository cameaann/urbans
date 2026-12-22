import { attributesFromForm } from '@/components/place-card';
import type { PlaceFormResult } from './actions';

/**
 * What was typed into a Place form, to give back with an error: React empties a form's
 * fields after each action, a failed one too. Used on the server after a failed save, and in
 * the browser when an image is refused before it is sent.
 */
export function typedFromForm(formData: FormData): NonNullable<PlaceFormResult['typed']> {
  return {
    name: text(formData, 'name'),
    address: text(formData, 'address'),
    description: formData.has('description') ? text(formData, 'description') : null,
    // The edit form's attributes, when it has them.
    attributes: attributesFromForm(formData) ?? undefined,
    // The edit form's image author, when a new image was chosen.
    imageAuthor: formData.has('image-author') ? text(formData, 'image-author') : undefined,
  };
}

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? '');
}
