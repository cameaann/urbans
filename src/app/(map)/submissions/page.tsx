import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import type { SupabaseClient } from '@supabase/supabase-js';
import { changedFields } from '@/components/place-change';
import { calendarDateText, getPlace, listSubmissions, type EditSubmission, type ImageSubmission, type Submission, type SubmissionRef } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { currentPerson, refusedChangeText } from '../current-person';
import { approveSubmissionAction, rejectSubmissionAction, type SubmissionNotice } from '../places/actions';
import { SubmissionNoticeLine } from './submission-notice';

const NOTICE_TEXT: Record<SubmissionNotice, string> = {
  'already-on-map': 'Not approved: a Place of the same name is already on the map close by.',
  'not-allowed': 'Not saved: only Organizers approve and reject submissions.',
  gone: refusedChangeText(null),
  'edit-changed': 'Nothing was done: this change was already handled, or its author has just changed it. Check the list again.',
};

type Props = { searchParams: Promise<{ notice?: string; existing?: string }> };

/**
 * Submissions waiting for approval (ADR-0009). An Organizer sees all of them and approves or
 * rejects each one; a Participant sees their own, waiting. New Places and changes to approved
 * ones; pending images join this list with their own ticket (#12).
 */
export default async function SubmissionsPage({ searchParams }: Props) {
  const { notice, existing } = await searchParams;
  const person = await currentPerson();
  if (!person) redirect(loginPath('/submissions'));
  const client = await sessionClient();
  const isOrganizer = person.role === 'organizer';
  const noticeText = notice && Object.hasOwn(NOTICE_TEXT, notice) ? NOTICE_TEXT[notice as SubmissionNotice] : null;
  // The Place already on the map, when approving found one: read here, by its id, so the
  // link's name comes from the database, never from the URL. getPlace refuses a malformed id.
  const [submissions, placeThere] = await Promise.all([
    listSubmissions(client).then((all) => all.filter(isShown)),
    notice === 'already-on-map' && existing ? placeForLink(client, existing) : null,
  ]);

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">{isOrganizer ? 'Submissions' : 'Your submissions'}</h1>
      {noticeText && <SubmissionNoticeLine text={noticeText} placeThere={placeThere} />}
      <p className="past-meetup-history-meta">
        {isOrganizer
          ? 'New Places and changes that Participants suggested. Approving makes them public; rejecting deletes them.'
          : 'Places you added and changes you suggested. Others will see each one once an Organizer approves it.'}
      </p>
      {submissions.length === 0 ? (
        <p className="panel-note">Nothing is waiting for approval.</p>
      ) : (
        <ol className="past-meetup-history submissions">
          {submissions.map((submission) => (
            <li key={submission.kind === 'edit' ? submission.editId : submission.placeId}>
              <Link href={`/places/${submission.placeId}`}>{submission.name}</Link>
              <p className="past-meetup-history-meta">
                {submission.address ? `${submission.address} · ` : ''}
                {submission.kind === 'edit' ? 'Change, suggested on ' : 'New Place, added on '}
                {calendarDateText(submission.submittedOn)}
              </p>
              {submission.kind === 'edit' && <WhatWouldChange submission={submission} />}
              {isOrganizer ? (
                <div className="form-actions submission-actions">
                  <form action={rejectSubmissionAction.bind(null, refTo(submission))}>
                    <button type="submit" className="secondary-button" aria-label={`Reject ${spokenName(submission)}`}>
                      Reject
                    </button>
                  </form>
                  <form action={approveSubmissionAction.bind(null, refTo(submission))}>
                    <button type="submit" aria-label={`Approve ${spokenName(submission)}`}>
                      Approve
                    </button>
                  </form>
                </div>
              ) : (
                <p className="waiting-mark">Waiting for approval</p>
              )}
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}

type ShownSubmission = Exclude<Submission, ImageSubmission>;

/** Pending images (#12) are listed once their preview is designed; until then no form sends one. */
function isShown(submission: Submission): submission is ShownSubmission {
  return submission.kind !== 'image';
}

/** Only what names the submission goes to the browser and back with its buttons. */
function refTo(submission: ShownSubmission): SubmissionRef {
  return submission.kind === 'edit'
    ? { kind: 'edit', editId: submission.editId }
    : { kind: 'new-place', placeId: submission.placeId };
}

function spokenName(submission: ShownSubmission): string {
  return submission.kind === 'edit' ? `the change to ${submission.name}` : submission.name;
}

/** Each field a pending edit would change, with its value now and the one suggested. */
function WhatWouldChange({ submission }: { submission: EditSubmission }) {
  const fields = changedFields(submission.current, submission.change);
  if (fields.length === 0) {
    return <p className="submission-changes">Nothing would change: the Place already has these values.</p>;
  }
  return (
    <ul className="submission-changes" aria-label={`Suggested changes to ${submission.name}`}>
      {fields.map(({ field, label, from, to, href }) => (
        <li key={field}>
          <span className="changed-field">{label}:</span>{' '}
          {from !== null && (
            <>
              <span className="changed-from">{from}</span> <span aria-hidden="true">→</span>
              <span className="visually-hidden">to</span>{' '}
            </>
          )}
          <span>{to}</span>
          {href && (
            <>
              {' '}
              <a href={href} target="_blank" rel="noopener noreferrer">
                See the new point
              </a>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The Place a notice links to. Only the link hangs on it: if it cannot be read, the notice stands without one. */
async function placeForLink(client: SupabaseClient, id: string) {
  try {
    return await getPlace(client, id);
  } catch (error) {
    console.error('Could not read the Place already on the map, for the link:', error);
    return null;
  }
}
