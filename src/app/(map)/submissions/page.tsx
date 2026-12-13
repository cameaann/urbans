import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import type { SupabaseClient } from '@supabase/supabase-js';
import { calendarDateText, getPlace, listSubmissions } from '@/lib/place-library';
import { sessionClient } from '@/lib/supabase-server';
import { currentPerson, refusedChangeText } from '../current-person';
import { approveSubmissionAction, rejectSubmissionAction, type SubmissionNotice } from '../places/actions';
import { SubmissionNoticeLine } from './submission-notice';

const NOTICE_TEXT: Record<SubmissionNotice, string> = {
  'already-on-map': 'Not approved: a Place of the same name is already on the map close by.',
  'not-allowed': 'Not saved: only Organizers approve and reject submissions.',
  gone: refusedChangeText(null),
};

type Props = { searchParams: Promise<{ notice?: string; existing?: string }> };

/**
 * Submissions waiting for approval (ADR-0009). An Organizer sees all of them and approves or
 * rejects each one; a Participant sees their own, waiting. For now only new Places;
 * pending edits and images join this list with their own tickets.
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
    listSubmissions(client),
    notice === 'already-on-map' && existing ? placeForLink(client, existing) : null,
  ]);

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">{isOrganizer ? 'Submissions' : 'Your submissions'}</h1>
      {noticeText && <SubmissionNoticeLine text={noticeText} placeThere={placeThere} />}
      <p className="past-meetup-history-meta">
        {isOrganizer
          ? 'New Places that Participants added. Approving puts a Place on the map; rejecting deletes it.'
          : 'Places you added. Others will see each one once an Organizer approves it.'}
      </p>
      {submissions.length === 0 ? (
        <p className="panel-note">Nothing is waiting for approval.</p>
      ) : (
        <ol className="past-meetup-history submissions">
          {submissions.map((submission) => (
            <li key={submission.placeId}>
              <Link href={`/places/${submission.placeId}`}>{submission.name}</Link>
              <p className="past-meetup-history-meta">
                {submission.address ? `${submission.address} · ` : ''}New Place, added on{' '}
                {calendarDateText(submission.submittedOn)}
              </p>
              {isOrganizer ? (
                <div className="form-actions submission-actions">
                  <form action={rejectSubmissionAction.bind(null, submission.placeId)}>
                    <button type="submit" className="secondary-button" aria-label={`Reject ${submission.name}`}>
                      Reject
                    </button>
                  </form>
                  <form action={approveSubmissionAction.bind(null, submission.placeId)}>
                    <button type="submit" aria-label={`Approve ${submission.name}`}>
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

/** The Place a notice links to. Only the link hangs on it: if it cannot be read, the notice stands without one. */
async function placeForLink(client: SupabaseClient, id: string) {
  try {
    return await getPlace(client, id);
  } catch (error) {
    console.error('Could not read the Place already on the map, for the link:', error);
    return null;
  }
}
