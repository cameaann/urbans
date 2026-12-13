import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOTTOM_SHEET_QUERY, coveredByPanel, MARGIN } from '@/app/(map)/panel-cover';

describe('how much of the map the open panel covers', () => {
  it('is the panel on the right in a window just over 760px, though the panel is wider than half of it', () => {
    // An 800px window: the 440px panel stands at 344px from the left.
    expect(coveredByPanel({ left: 344, top: 16 }, { width: 800, height: 700, bottomSheet: false })).toEqual([
      800 - 344 + MARGIN,
      MARGIN,
    ]);
  });

  it('is the sheet along the bottom on a phone', () => {
    expect(coveredByPanel({ left: 8, top: 400 }, { width: 390, height: 800, bottomSheet: true })).toEqual([
      MARGIN,
      800 - 400 + MARGIN,
    ]);
  });

  it('is nothing but the margin when no panel is open', () => {
    expect(coveredByPanel(null, { width: 800, height: 700, bottomSheet: false })).toEqual([MARGIN, MARGIN]);
  });

  it('is asked at the same width at which the stylesheet turns the panel into a bottom sheet', () => {
    const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');

    expect(css).toMatch(new RegExp(`@media ${escape(BOTTOM_SHEET_QUERY)} \\{\\s*\\.panel \\{`));
  });
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
