'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Point } from '@/lib/place-library';
import type { MapSuggestion } from '@/lib/place-search';
import { MapSearch } from './map-search';

/**
 * Picking a Place's point. A form that needs a point (add a Place, edit one) turns
 * picking on; while it is on, the map sets the point on a click and moves it when the
 * marker is dragged, and a search by name can put it on a place it finds.
 * The map sits in the layout and the form in the page, so the point lives here, above both.
 */

/**
 * null: no form is picking. Otherwise the point picked so far (null before the first one),
 * `jump`, which grows each time the map should go to the point rather than only show it
 * (after a search, the place found may be far outside the view), and `centre`, which grows
 * each time the form asks for the point in the middle of what the map shows: the keyboard's
 * way to place it, after moving the map with the arrow keys.
 */
type Picking = { point: Point | null; jump: number; centre: number } | null;

const PickingContext = createContext<{ picking: Picking; setPicking: (update: (current: Picking) => Picking) => void }>({
  picking: null,
  setPicking: () => {},
});

export function PointPickerProvider({ children }: { children: ReactNode }) {
  const [picking, setPicking] = useState<Picking>(null);
  return <PickingContext.Provider value={{ picking, setPicking }}>{children}</PickingContext.Provider>;
}

/**
 * For the map: whether a form is picking, the point so far, when to go to it, when to put
 * it in the middle of the view, and how to set it.
 */
export function usePointPicking(): {
  picking: boolean;
  point: Point | null;
  jump: number;
  centre: number;
  setPoint: (point: Point) => void;
} {
  const { picking, setPicking } = useContext(PickingContext);
  // Stable, so the map's effects that use it run only when picking starts or stops.
  const setPoint = useCallback(
    (point: Point) =>
      setPicking((current) => ({ point: rounded(point), jump: current?.jump ?? 0, centre: current?.centre ?? 0 })),
    [setPicking],
  );
  return {
    picking: picking !== null,
    point: picking?.point ?? null,
    jump: picking?.jump ?? 0,
    centre: picking?.centre ?? 0,
    setPoint,
  };
}

// Six decimals is about 10 cm: finer than anyone can click.
function rounded({ latitude, longitude }: Point): Point {
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return { latitude: round(latitude), longitude: round(longitude) };
}

/**
 * The point part of a Place form: a search by name, and a line saying what to do on the
 * map. The point itself goes with the form in hidden fields; people never see coordinates.
 * `onFound` hears which place a search found, so the form can use its name and address;
 * `onMoved` hears each point set on the map itself (a click, a drag, the middle of the map),
 * so the form can look up the address there.
 */
export function PointFields({
  initial,
  onFound,
  onMoved,
}: {
  initial: Point | null;
  onFound?: (found: MapSuggestion) => void;
  onMoved?: (point: Point) => void;
}) {
  const { picking, setPicking } = useContext(PickingContext);

  // Picking is on while the form is on the page; an edit starts at the Place's own point.
  useEffect(() => {
    setPicking(() => ({ point: initial, jump: 0, centre: 0 }));
    return () => setPicking(() => null);
    // Only on mount: later points come from the map or the search.
  }, []);

  const point = picking?.point ?? initial;

  // Tell the form when the point moved on the map: not the point the form opened with,
  // and not one a search set (its answer brings its own address).
  const seen = useRef({ latitude: point?.latitude, longitude: point?.longitude, bySearch: false });
  useEffect(() => {
    const last = seen.current;
    if (!point || (point.latitude === last.latitude && point.longitude === last.longitude)) return;
    const bySearch = last.bySearch;
    seen.current = { latitude: point.latitude, longitude: point.longitude, bySearch: false };
    if (!bySearch) onMoved?.(point);
  }, [point?.latitude, point?.longitude]);

  const found = (suggestion: MapSuggestion) => {
    seen.current.bySearch = true;
    // Go there: the place found may be outside what the map shows now.
    setPicking((current) => ({
      point: rounded(suggestion.point),
      jump: (current?.jump ?? 0) + 1,
      centre: current?.centre ?? 0,
    }));
    onFound?.(suggestion);
  };
  // The map hears this and puts the point in the middle of what it shows.
  const toCentre = () =>
    setPicking((current) => ({ point: current?.point ?? null, jump: current?.jump ?? 0, centre: (current?.centre ?? 0) + 1 }));

  return (
    <fieldset className="point-fields">
      <legend>Where it is</legend>
      <MapSearch onPick={found} />
      <p className="form-hint" role="status">
        {point
          ? 'The marker shows where the Place is. Drag it to adjust, or click the map elsewhere.'
          : 'Search above, or find the place on the map and click it.'}
      </p>
      {/* The keyboard's way, when the search doesn't find the place: move the map with the
          arrow keys (focus the map first), then press this. */}
      <button type="button" className="secondary-button point-to-centre" onClick={toCentre}>
        Put the point in the middle of the map
      </button>
      <input type="hidden" name="latitude" value={point?.latitude ?? ''} />
      <input type="hidden" name="longitude" value={point?.longitude ?? ''} />
    </fieldset>
  );
}
