'use client';

import { PanelClose } from '@/components/panel-close';

/**
 * Shown in the panel when a page or a change beside the map fails, for example when Auth
 * or the database can't be reached while saving. The map stays: it loaded in the layout.
 * When the map itself can't load, the root error page (src/app/error.tsx) shows instead.
 */
export default function MapPanelError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="panel">
      <PanelClose />
      <h1 className="panel-heading">Something went wrong</h1>
      <div className="card-block panel-note" role="alert">
        <p>This didn&apos;t work, and if you were saving a change, it may not have been saved. Please try again in a moment.</p>
        <button type="button" className="panel-button" onClick={() => reset()}>
          Try again
        </button>
      </div>
    </main>
  );
}
