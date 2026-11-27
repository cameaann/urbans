import Link from 'next/link';

/**
 * The round button that closes the panel and shows the map.
 * The cross is drawn, not typed: a "×" glyph sits off-centre by a different amount in every font.
 */
export function PanelClose() {
  return (
    <Link href="/" className="panel-close" aria-label="Close and show the map">
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path d="M1 1 11 11M11 1 1 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </Link>
  );
}
