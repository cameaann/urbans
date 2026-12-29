'use client';

import { useActionState, useRef, useState, useTransition, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from '@/components/icons';
import { calendarDateText, pastMeetupsText, type CalendarDate, type PastMeetup } from '@/lib/place-library';

/** What the form shows after a failed add: why, and what was typed, so it is not lost. */
export type PastMeetupFormResult = { error: string | null; typed?: { date: string; instagramUrl: string } };

/** What an Organizer can do with the Past meetups of one Place. */
export type PastMeetupControls = {
  add: (previous: PastMeetupFormResult, formData: FormData) => Promise<PastMeetupFormResult>;
  /** Gives back why it was not deleted, or null once it is. */
  remove: (date: CalendarDate) => Promise<string | null>;
  /** Today in Helsinki, the last day a Past meetup can have. */
  today: CalendarDate;
};

/**
 * The club's history at the Place: how many times, when last, and every date. An Organizer
 * also gets a pencil, which opens a form to add one and a bin on each date; for anyone else,
 * and until it is pressed, the block is only for reading.
 */
export function PastMeetups({ pastMeetups, controls }: { pastMeetups: PastMeetup[]; controls?: PastMeetupControls }) {
  const [open, setOpen] = useState(false);
  /** The date whose deletion is being asked about. */
  const [chosen, setChosen] = useState<CalendarDate | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDeleting] = useTransition();
  const pencil = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const bins = useRef(new Map<CalendarDate, HTMLButtonElement>());
  // The library gives them newest first.
  const last = pastMeetups[0];

  // A pressed button that goes away takes the keyboard focus with it, so each of these hands
  // the focus on: to the pencil, to the bin that was pressed, or to Done.
  function close() {
    flushSync(() => {
      setOpen(false);
      choose(null);
    });
    pencil.current?.focus();
  }

  function choose(date: CalendarDate | null) {
    setChosen(date);
    setDeleteError(null);
  }

  function keep(date: CalendarDate) {
    flushSync(() => choose(null));
    bins.current.get(date)?.focus();
  }

  function remove(date: CalendarDate) {
    if (!controls) return;
    startDeleting(async () => {
      const error = await controls.remove(date);
      if (!error) done.current?.focus();
      startDeleting(() => {
        setDeleteError(error);
        if (!error) setChosen(null);
      });
    });
  }

  return (
    <section className="card-block past-meetups" aria-labelledby="past-meetups-heading">
      <div className="past-meetups-head">
        {last && (
          <span className="past-meetups-count" aria-hidden="true">
            {pastMeetups.length}
          </span>
        )}
        <div>
          <h2 id="past-meetups-heading">Past meetups</h2>
          {last ? (
            <>
              <p className="past-meetups-last" aria-hidden="true">
                last on {calendarDateText(last.date)}
              </p>
              <p className="visually-hidden">{pastMeetupsText(pastMeetups.length, last.date)}</p>
            </>
          ) : (
            <p className="past-meetups-last">{pastMeetupsText(0, null)}</p>
          )}
        </div>
        {controls && !open && (
          <button
            ref={pencil}
            type="button"
            className="round-icon past-meetups-edit"
            aria-label="Edit Past meetups"
            title="Edit Past meetups"
            onClick={() => setOpen(true)}
          >
            <Icon name="pencil" size={18} />
          </button>
        )}
      </div>
      {last && (
        <ul aria-label="Past meetups">
          {pastMeetups.map(({ date, instagramUrl }) => (
            <li key={date} className={chosen === date ? 'chosen' : undefined}>
              <time dateTime={date}>{calendarDateText(date)}</time>
              {instagramUrl && (
                <a
                  className="round-icon"
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${calendarDateText(date)} on Instagram`}
                >
                  <Icon name="instagram" size={13} />
                </a>
              )}
              {open && (
                <button
                  ref={(button) => {
                    if (button) bins.current.set(date, button);
                    else bins.current.delete(date);
                  }}
                  type="button"
                  aria-label={`Delete ${calendarDateText(date)}`}
                  disabled={deleting}
                  onClick={() => choose(date)}
                >
                  <Icon name="trash" size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {chosen && (
        // A new one for each date, so the focus moves to Keep again.
        <div key={chosen} className="meetup-confirm" role="group" aria-labelledby="meetup-confirm-question">
          <p id="meetup-confirm-question">Delete the meetup on {calendarDateText(chosen)}?</p>
          {deleteError && (
            <p className="form-error" role="alert">
              {deleteError}
            </p>
          )}
          <div className="meetup-buttons">
            <button type="button" className="quiet-button" autoFocus disabled={deleting} onClick={() => keep(chosen)}>
              Keep
            </button>
            <button type="button" className="small-button delete-button" disabled={deleting} onClick={() => remove(chosen)}>
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </div>
      )}
      {controls && open && <AddPastMeetup controls={controls} done={done} onDone={close} />}
    </section>
  );
}

/** The form that adds one; it stays open after adding, for the next one. */
function AddPastMeetup({
  controls,
  done,
  onDone,
}: {
  controls: PastMeetupControls;
  done: RefObject<HTMLButtonElement | null>;
  onDone: () => void;
}) {
  const [result, formAction, pending] = useActionState(controls.add, { error: null });
  return (
    // The library checks what is typed and says what is wrong; the browser's own check would
    // refuse a link without "https://", which the library takes.
    <form action={formAction} className="meetup-form" noValidate>
      <label>
        Date of a past meetup
        {/* React empties the fields after each send; what was typed comes back with an error. */}
        <input name="date" type="date" max={controls.today} autoFocus defaultValue={result.typed?.date} />
      </label>
      <label>
        <span>
          Instagram link <span className="optional">(optional)</span>
        </span>
        <input
          name="instagram-url"
          type="url"
          autoComplete="off"
          placeholder="https://www.instagram.com/p/…"
          defaultValue={result.typed?.instagramUrl}
        />
      </label>
      {result.error && (
        <p className="form-error" role="alert">
          {result.error}
        </p>
      )}
      <div className="meetup-buttons">
        <button ref={done} type="button" className="quiet-button" onClick={onDone}>
          Done
        </button>
        <button type="submit" className="small-button" disabled={pending}>
          {pending ? 'Adding…' : 'Add meetup'}
        </button>
      </div>
    </form>
  );
}
