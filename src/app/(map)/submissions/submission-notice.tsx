import Link from 'next/link';

/**
 * The line at the top of the submissions list when an approval, a rejection or a change did
 * not go through. `placeThere`: the Place already on the map when approving found a second
 * copy, read from the database by its id, for a link to it; null when there is none or it
 * could not be read, and the line stands without the link.
 */
export function SubmissionNoticeLine({
  text,
  placeThere,
}: {
  text: string;
  placeThere: { id: string; name: string } | null;
}) {
  return (
    <p className="card-block panel-note form-error" role="alert">
      {text}
      {placeThere && (
        <>
          {' '}
          <Link href={`/places/${placeThere.id}`}>Open {placeThere.name}</Link>
        </>
      )}
    </p>
  );
}
