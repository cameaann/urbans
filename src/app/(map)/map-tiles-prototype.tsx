'use client';
// PROTOTYPE (branch prototype/map-tiles) — throwaway.
// Question: which free map tiles suit the app (and the soft sage Place card) better than plain OpenStreetMap?
// ?tiles=<key> switches the map's tile layer; the choice is also kept in sessionStorage so it survives
// opening and closing Places.
// CARTO Positron and Voyager were tried and dropped: their tiles now carry an "API key required" watermark. Arrow keys or the bar at the top cycle through the options.
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const STADIA = '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a>';
const STAMEN = '&copy; <a href="https://stamen.com/">Stamen Design</a>';

export type TileOption = {
  key: string;
  name: string;
  /** Terms in one line, for the bar: key needed or not, use allowed. */
  terms: string;
  url: string;
  attribution: string;
  maxZoom: number;
  subdomains?: string;
};

export const TILE_OPTIONS: TileOption[] = [
  {
    key: 'osm',
    name: 'OpenStreetMap (now)',
    terms: 'no key · light use only',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: OSM,
    maxZoom: 19,
  },
  {
    key: 'alidade',
    name: 'Stadia Alidade Smooth',
    terms: 'free key on a live site',
    url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png',
    attribution: `${STADIA} ${OSM}`,
    maxZoom: 20,
  },
  {
    key: 'toner-lite',
    name: 'Stamen Toner Lite',
    terms: 'free key on a live site',
    url: 'https://tiles.stadiamaps.com/tiles/stamen_toner_lite/{z}/{x}/{y}{r}.png',
    attribution: `${STADIA} ${STAMEN} ${OSM}`,
    maxZoom: 20,
  },
  {
    key: 'watercolor',
    name: 'Stamen Watercolor',
    terms: 'free key on a live site · no street names',
    url: 'https://tiles.stadiamaps.com/tiles/stamen_watercolor/{z}/{x}/{y}.jpg',
    attribution: `${STADIA} ${STAMEN} ${OSM}`,
    maxZoom: 16,
  },
];

const STORE_KEY = 'urbans:prototype-tiles';

/** The chosen tile option: from the URL, else the last one chosen in this tab, else Alidade Smooth. */
export function useTileOption(): TileOption {
  const fromUrl = useSearchParams().get('tiles');
  let key = fromUrl;
  if (typeof window !== 'undefined') {
    if (fromUrl) sessionStorage.setItem(STORE_KEY, fromUrl);
    else key = sessionStorage.getItem(STORE_KEY);
  }
  return TILE_OPTIONS.find((o) => o.key === key) ?? TILE_OPTIONS[1];
}

export function TileSwitcher({ current }: { current: TileOption }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const index = TILE_OPTIONS.indexOf(current);

  const step = (by: number) => {
    const next = TILE_OPTIONS[(index + by + TILE_OPTIONS.length) % TILE_OPTIONS.length];
    const q = new URLSearchParams(params.toString());
    q.set('tiles', next.key);
    router.replace(`${pathname}?${q}`, { scroll: false });
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (process.env.NODE_ENV === 'production') return null;
  return (
    <div className="proto-tiles" role="toolbar" aria-label="Prototype: map tiles">
      <button type="button" onClick={() => step(-1)} aria-label="Previous map">
        ←
      </button>
      <span>
        {index + 1}/{TILE_OPTIONS.length} {current.name}
        <small>{current.terms}</small>
      </span>
      <button type="button" onClick={() => step(1)} aria-label="Next map">
        →
      </button>
    </div>
  );
}
