'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Point } from '@/lib/place-library';
import type { MapSuggestion } from '@/lib/place-search';
import { MapSearch } from './map-search';

/**
 * Picking a Place's point. A form that needs a point (add a Place, edit one) turns
 * picking on; while it is on, the map sets the point on a click and moves it when the
 * marker is dragged, and the form can move it too: to a place a search found, or to the
 * address typed. The map sits in the layout and the form in the page, so the point lives
 * here, above both.
 */

/**
 * null: no form is picking. Otherwise:
 * - `point`, picked so far (null before the first one);
 * - `jump`, which grows each time the map should go to the point rather than only show it
 *   (a place found by search, or at the address typed, may be far outside the view);
 * - `centre`, which grows each time the form asks for the point in the middle of what the
 *   map shows: the keyboard's way to place it, after moving the map with the arrow keys;
 * - `by`: who set the point last, the map (a click, a drag, the middle) or the form. The
 *   form looks up the address only for a point the map set, so the two don't chase each other;
 * - `movable`: whether the map may move the point. Adding a Place, it may (a click, a drag).
 *   Editing one, it may not: a stray click on the map must not move the Place and change its
 *   address; there the point follows only the address typed.
 */
type Picking = { point: Point | null; jump: number; centre: number; by: 'map' | 'form'; movable: boolean } | null;

const PickingContext = createContext<{ picking: Picking; setPicking: (update: (current: Picking) => Picking) => void }>({
  picking: null,
  setPicking: () => {},
});

export function PointPickerProvider({ children }: { children: ReactNode }) {
  const [picking, setPicking] = useState<Picking>(null);
  return <PickingContext.Provider value={{ picking, setPicking }}>{children}</PickingContext.Provider>;
}

/**
 * For the map: whether a form is picking, the point so far, whether the map may move it,
 * when to go to it, when to put it in the middle of the view, and how to set it.
 */
export function usePointPicking(): {
  picking: boolean;
  point: Point | null;
  movable: boolean;
  jump: number;
  centre: number;
  setPoint: (point: Point) => void;
} {
  const { picking, setPicking } = useContext(PickingContext);
  // Stable, so the map's effects that use it run only when picking starts or stops.
  const setPoint = useCallback(
    (point: Point) =>
      setPicking((current) => (current?.movable ? { ...current, point: rounded(point), by: 'map' } : current)),
    [setPicking],
  );
  return {
    picking: picking !== null,
    point: picking?.point ?? null,
    movable: picking?.movable ?? false,
    jump: picking?.jump ?? 0,
    centre: picking?.centre ?? 0,
    setPoint,
  };
}

/** For a form: moves the point (a place found, the address typed) and takes the map there. */
export function useMovePoint(): (point: Point) => void {
  const { setPicking } = useContext(PickingContext);
  return useCallback(
    (point: Point) =>
      setPicking((current) => current && { ...current, point: rounded(point), jump: current.jump + 1, by: 'form' }),
    [setPicking],
  );
}

// Six decimals is about 10 cm: finer than anyone can click.
function rounded({ latitude, longitude }: Point): Point {
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return { latitude: round(latitude), longitude: round(longitude) };
}

/**
 * The point part of a Place form. The point itself goes with the form in hidden fields;
 * people never see coordinates. Adding a Place, it also has a search by
 * name, a line saying what to do on the map, and the keyboard's way to place the point, and
 * the map may move the point. `editing` a Place, it has none of these: the point moves only
 * with the address the form types (useMovePoint).
 * `onFound` hears which place a search found, so the form can use its name and address;
 * `onMoved` hears each point set on the map itself (a click, a drag, the middle of the map),
 * so the form can look up the address there.
 */
export function PointFields({
  initial,
  editing = false,
  onFound,
  onMoved,
}: {
  initial: Point | null;
  editing?: boolean;
  onFound?: (found: MapSuggestion) => void;
  onMoved?: (point: Point) => void;
}) {
  const { picking, setPicking } = useContext(PickingContext);
  const movePoint = useMovePoint();

  // Picking is on while the form is on the page; an edit starts at the Place's own point.
  useEffect(() => {
    setPicking(() => ({ point: initial, jump: 0, centre: 0, by: 'form', movable: !editing }));
    return () => setPicking(() => null);
    // Only on mount: later points come from the map, the search or the address.
  }, []);

  const point = picking?.point ?? initial;

  // Tell the form when the map moved the point.
  const seen = useRef({ latitude: point?.latitude, longitude: point?.longitude });
  useEffect(() => {
    if (!point || (point.latitude === seen.current.latitude && point.longitude === seen.current.longitude)) return;
    seen.current = { latitude: point.latitude, longitude: point.longitude };
    if (picking?.by === 'map') onMoved?.(point);
  }, [point?.latitude, point?.longitude]);

  const found = (suggestion: MapSuggestion) => {
    // Go there: the place found may be outside what the map shows now.
    movePoint(suggestion.point);
    onFound?.(suggestion);
  };
  // The map hears this and puts the point in the middle of what it shows.
  const toCentre = () =>
    setPicking((current) =>
      current && { ...current, centre: current.centre + 1 },
    );

  const hidden = (
    <>
      <input type="hidden" name="latitude" value={point?.latitude ?? ''} />
      <input type="hidden" name="longitude" value={point?.longitude ?? ''} />
    </>
  );
  if (editing) return hidden;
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
      {hidden}
    </fieldset>
  );
}
