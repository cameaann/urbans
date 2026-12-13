'use client';

// Shown when a page fails on the server, for example when the database can't be reached.
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="error-page">
      <h1>The Places can&apos;t be loaded right now</h1>
      <p>Please try again in a moment.</p>
      <button type="button" onClick={() => reset()}>
        Try again
      </button>
    </main>
  );
}
