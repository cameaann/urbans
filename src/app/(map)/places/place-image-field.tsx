'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import type { PlaceImage } from '@/lib/place-library';

/**
 * The Place image inside a Place form, adding or editing (issues #11, #12): the image slot is the file picker, and the new image shows there at once. Once a file is chosen, its author's name
 * and the confirmation "I made this, or its author agreed to it being shown here" (ADR-0008)
 * unfold under it. An Organizer can mark the image there now for removal. Nothing is sent
 * until the form is.
 *
 * What it sends with the form: `image` (the file, empty when none was chosen), `image-author`,
 * `image-consent` ("yes" when ticked), and `image-remove` ("yes" to remove the image there now).
 */
export function PlaceImageField({
  image,
  isWaiting = false,
  canRemove,
  optional = false,
  placeName,
  typedAuthor,
}: {
  image: PlaceImage | null;
  /** Whether `image` is the Participant's own, sent before and waiting for an Organizer. */
  isWaiting?: boolean;
  /** Whether to show the bin: Organizers, and anyone on an image just chosen for a new Place. */
  canRemove: boolean;
  /** Whether to say that the image may be left out. */
  optional?: boolean;
  placeName: string;
  /** The author's name as typed before a failed save; the file itself is chosen again. */
  typedAuthor?: string;
}) {
  const fileField = useRef<HTMLInputElement>(null);
  // The file just chosen, as a preview, before it is sent.
  const [chosen, setChosen] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [author, setAuthor] = useState(typedAuthor ?? '');
  const current = removed ? null : image;
  const shownUrl = chosen ?? current?.url ?? null;
  // The credit as it will show; the image there now keeps its own until a new one is chosen.
  const shownAuthor = chosen ? author.trim() : current?.author ?? '';

  function choose(file: File | undefined) {
    // The previous preview is no longer shown, so its memory is let go.
    if (chosen) URL.revokeObjectURL(chosen);
    setChosen(file ? URL.createObjectURL(file) : null);
    if (file) setRemoved(false);
  }

  function remove() {
    if (chosen) {
      // Only the file just chosen goes: the image there before shows again.
      if (fileField.current) fileField.current.value = '';
      choose(undefined);
    } else {
      setRemoved(true);
    }
  }

  return (
    <div className="image-field">
      <div className="image-slot">
        {/* The slot where the image goes is where it is chosen: the whole slot opens the file picker. */}
        <label className={`place-image image-picker${shownUrl ? ' image-picker-shown' : ''}`}>
          <input
            ref={fileField}
            id="place-image-file"
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={current ? 'Choose a new image' : 'Choose an image'}
            onChange={(event) => choose(event.currentTarget.files?.[0])}
          />
          {shownUrl ? (
            <>
              <img src={shownUrl} alt={placeName} />
              {shownAuthor && <span className="image-picker-credit">by {shownAuthor}</span>}
            </>
          ) : (
            <span className="image-picker-empty">
              <span className="round-icon">
                <Icon name="camera" size={20} />
              </span>
              <strong>Add an image</strong>
              <span>{optional && 'Optional. '}A photo or a sketch of the Place</span>
            </span>
          )}
        </label>
        {shownUrl && (
          // The bin and Change side by side at the slot's foot, away from the panel's close button.
          <div className="image-slot-actions">
            {canRemove && (
              <button
                type="button"
                className="image-slot-button remove-image-button"
                onClick={remove}
                aria-label={chosen ? 'Do not use this image' : 'Remove the image'}
                title={chosen ? 'Do not use this image' : 'Remove the image'}
              >
                <Icon name="trash" size={16} />
              </button>
            )}
            {/* Opens the same file picker as the whole slot; the slot's own label names it for screen readers. */}
            <label htmlFor="place-image-file" className="image-slot-button" aria-hidden="true">
              <Icon name="camera" size={16} />
              Change
            </label>
          </div>
        )}
      </div>
      {isWaiting && !chosen && <p className="suggestion-note">Your image, waiting for approval</p>}
      {removed && <input type="hidden" name="image-remove" value="yes" />}
      {removed && (
        <p className="form-hint image-removed-note">
          The image will be removed when you save.{' '}
          <button type="button" className="text-button" onClick={() => setRemoved(false)}>
            Keep it
          </button>
        </p>
      )}

      {/* Only once a new image is chosen does the form ask about its author. */}
      {chosen && (
        <div className="image-details">
          <div className="field">
            <label htmlFor="place-image-author">Author</label>
            <input
              id="place-image-author"
              name="image-author"
              required
              autoComplete="off"
              placeholder="Who made it"
              defaultValue={author}
              onInput={(event) => setAuthor(event.currentTarget.value)}
            />
            <p className="form-hint">Shown under the image: by …</p>
          </div>
          <label className="consent">
            <input type="checkbox" name="image-consent" value="yes" required />
            <span>I made this, or its author agreed to it being shown here.</span>
          </label>
        </div>
      )}
    </div>
  );
}
