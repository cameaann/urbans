/**
 * Up to this width the panel is a sheet along the bottom; wider, it stands on the right.
 * Keep it the same as the `max-width: 760px` media query for `.panel` in globals.css
 * (tests/panel-cover.test.ts checks they agree).
 */
export const BOTTOM_SHEET_QUERY = '(max-width: 760px)';

/** Space kept between a point brought into view and the edge of what is visible, in pixels. */
export const MARGIN = 24;

/**
 * How much of the map's right and bottom edges the open panel covers, plus MARGIN, in pixels.
 * `panel`: where the panel is on the screen, or null when none is open. `bottomSheet`: whether
 * the window matches BOTTOM_SHEET_QUERY. That is asked the way the stylesheet decides it,
 * because the panel's own width cannot tell: the 440px panel on the right is wider than half
 * of a window just over 760px.
 */
export function coveredByPanel(
  panel: { left: number; top: number } | null,
  window: { width: number; height: number; bottomSheet: boolean },
): [right: number, bottom: number] {
  if (!panel) return [MARGIN, MARGIN];
  if (window.bottomSheet) return [MARGIN, window.height - panel.top + MARGIN];
  return [window.width - panel.left + MARGIN, MARGIN];
}
