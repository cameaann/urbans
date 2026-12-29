import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Icon } from '@/components/icons';
import { PanelClose } from '@/components/panel-close';
import { loginPath } from '@/lib/login';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUGGESTED_TEXT } from '@/components/place-card';
import { changedFields } from '@/components/place-change';
import {
  calendarDateText,
  getPlace,
  listSubmissions,
  pendingImageUrls,
  type EditSubmission,
  type Submission,
  type SubmissionRef,
  type WaitingImage,
} from '@/lib/place-library';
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
 * rejects each one; a Participant sees their own, waiting. New Places, each with the image sent
 * with it, changes to approved ones, and images.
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
  const imageUrls = await previewUrls(client, submissions);

  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">{isOrganizer ? 'Submissions' : 'Your submissions'}</h1>
      {noticeText && <SubmissionNoticeLine text={noticeText} placeThere={placeThere} />}
      <p className="past-meetup-history-meta">
        {isOrganizer
          ? 'New Places, changes and images that Participants suggested. Approving makes them public; rejecting deletes them.'
          : 'Places you added, and changes and images you suggested. Others will see each one once an Organizer approves it.'}
      </p>
      {submissions.length === 0 ? (
        <p className="panel-note">Nothing is waiting for approval.</p>
      ) : (
        <ol className="submissions">
          {submissions.map((submission) => {
            const image = imageOf(submission);
            const previewUrl = image ? imageUrls.get(image.imagePath) : undefined;
            return (
              <li key={keyOf(submission)}>
                {/* The whole head opens the Place; only its name is the link's text. */}
                <div className="submission-head">
                  <Link href={`/places/${submission.placeId}`}>{submission.name}</Link>
                  <Icon name="chevron" size={18} />
                  {submission.address && <p className="past-meetup-history-meta">{submission.address}</p>}
                  <p className="past-meetup-history-meta">
                    {KIND_TEXT[submission.kind]} · {calendarDateText(submission.submittedOn)}
                  </p>
                </div>
                {submission.kind === 'edit' && <WhatWouldChange submission={submission} own={!isOrganizer} />}
                {image && <SuggestedImage name={submission.name} image={image} url={previewUrl} />}
                {isOrganizer ? (
                  <div className="submission-actions">
                    <form action={rejectSubmissionAction.bind(null, refTo(submission))}>
                      <button type="submit" className="quiet-button" aria-label={`Reject ${spokenName(submission)}`}>
                        Reject
                      </button>
                    </form>
                    {/* An image nobody can see here is not approved unseen. */}
                    {(!image || previewUrl) && (
                      <form action={approveSubmissionAction.bind(null, refTo(submission))}>
                        <button type="submit" className="small-button" aria-label={`Approve ${spokenName(submission)}`}>
                          Approve
                        </button>
                      </form>
                    )}
                  </div>
                ) : (
                  // A change says so itself, field by field.
                  submission.kind !== 'edit' && <p className="waiting-mark">Waiting for approval</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}

const KIND_TEXT: Record<Submission['kind'], string> = { 'new-place': 'New Place', edit: 'Change', image: 'Image' };

/** The image a submission carries: an image of its own, or the one sent with a new Place. */
function imageOf(submission: Submission): WaitingImage | null {
  if (submission.kind === 'image') return submission;
  return submission.kind === 'new-place' ? submission.image : null;
}

function keyOf(submission: Submission): string {
  return submission.kind === 'edit' ? submission.editId : submission.kind === 'image' ? submission.imageId : submission.placeId;
}

/** Only what names the submission goes to the browser and back with its buttons. */
function refTo(submission: Submission): SubmissionRef {
  switch (submission.kind) {
    case 'edit':
      return { kind: 'edit', editId: submission.editId };
    case 'image':
      return { kind: 'image', imageId: submission.imageId };
    case 'new-place':
      return { kind: 'new-place', placeId: submission.placeId, imageId: submission.image?.imageId };
  }
}

function spokenName(submission: Submission): string {
  if (submission.kind === 'edit') return `the change to ${submission.name}`;
  if (submission.kind === 'image') return `the image of ${submission.name}`;
  return submission.name;
}

/** Addresses of the images in the list. If they cannot be read, the list still shows, without the images. */
async function previewUrls(client: SupabaseClient, submissions: Submission[]): Promise<Map<string, string>> {
  const paths = submissions.flatMap((submission) => imageOf(submission)?.imagePath ?? []);
  try {
    return await pendingImageUrls(client, paths);
  } catch (error) {
    console.error('Could not read the images waiting for approval:', error);
    return new Map();
  }
}

/** The suggested image, large, and under it, small, the one it would replace. */
function SuggestedImage({ name, image, url }: { name: string; image: WaitingImage; url: string | undefined }) {
  const { imageAuthor, current } = image;
  return (
    <>
      {url ? (
        <figure className="place-image place-image-shown">
          <img src={url} alt={`Suggested image of ${name}`} />
          <figcaption>by {imageAuthor}</figcaption>
        </figure>
      ) : (
        <p className="submission-changes">The image by {imageAuthor} cannot be shown now. Open this page again later.</p>
      )}
      {current && (
        <div className="replaced-image">
          <img src={current.url} alt={`Image of ${name} now`} />
          <p>Replaces the image by {current.author}</p>
        </div>
      )}
    </>
  );
}

/**
 * Each field a pending edit would change, with its value now and the one suggested. To its
 * author (`own`) it says that the new value is the one they suggested.
 */
function WhatWouldChange({ submission, own }: { submission: EditSubmission; own: boolean }) {
  const fields = changedFields(submission.current, submission.change);
  if (fields.length === 0) {
    return <p className="submission-changes">Nothing would change: the Place already has these values.</p>;
  }
  return (
    <ul className="submission-changes" aria-label={`Suggested changes to ${submission.name}`}>
      {fields.map(({ field, label, from, to, href }) => (
        <li key={field}>
          {href ? (
            // The suggested point, opened on a map.
            <a href={href} target="_blank" rel="noopener noreferrer" className="new-point">
              <Icon name="pin" size={15} />
              <span>
                {label} {to}
                {own && ', waiting for approval'}
              </span>
            </a>
          ) : (
            <>
              <span className="changed-field">{own ? `${SUGGESTED_TEXT[field] ?? `${label}, new value`} you suggested` : label}:</span>{' '}
              {!own && from !== null && (
                <>
                  <span className="changed-from">{from}</span> <span aria-hidden="true">→</span>
                  <span className="visually-hidden">to</span>{' '}
                </>
              )}
              {own ? <strong>{to}</strong> : <span>{to}</span>}
              {own && ', waiting for approval'}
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
