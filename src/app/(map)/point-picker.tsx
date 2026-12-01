'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * Picking a Place's point. A form that needs a point (add a Place, edit one) turns
 * picking on; while it is on, the map sets the point on a click and moves it when the
 * marker is dragged, and the form shows the same point in its coordinate fields.
 * The map sits in the layout and the form in the page, so the point lives here, above both.
 */

export type Point = { latitude: number; longitude: number };

/** null: no form is picking. Otherwise the point picked so far, or null before the first click. */
type Picking = { point: Point | null } | null;

const PickingContext = createContext<{ picking: Picking; setPicking: (picking: Picking) => void }>({
  picking: null,
  setPicking: () => {},
});

export function PointPickerProvider({ children }: { children: ReactNode }) {
  const [picking, setPicking] = useState<Picking>(null);
  return <PickingContext.Provider value={{ picking, setPicking }}>{children}</PickingContext.Provider>;
}

/** For the map: whether a form is picking, the point so far, and how to set it. */
export function usePointPicking(): { picking: boolean; point: Point | null; setPoint: (point: Point) => void } {
  const { picking, setPicking } = useContext(PickingContext);
  // Stable, so the map's effects that use it run only when picking starts or stops.
  const setPoint = useCallback((point: Point) => setPicking({ point: rounded(point) }), [setPicking]);
  return { picking: picking !== null, point: picking?.point ?? null, setPoint };
}

// Six decimals is about 10 cm: finer than anyone can click.
function rounded({ latitude, longitude }: Point): Point {
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return { latitude: round(latitude), longitude: round(longitude) };
}

/**
 * The point fields of a Place form: latitude and longitude, filled in by the map and
 * sent with the form. They can also be typed in, which is the keyboard's way to set the point.
 */
export function PointFields({ initial }: { initial: Point | null }) {
  const { picking, setPicking } = useContext(PickingContext);

  // Picking is on while the form is on the page.
  useEffect(() => {
    setPicking({ point: initial });
    return () => setPicking(null);
    // Only on mount: later points come from the map or the fields.
  }, []);

  const point = picking?.point ?? initial;
  return (
    <fieldset className="point-fields">
      <legend>Point on the map</legend>
      <p className="form-hint">
        {point ? 'Drag the marker to move it, or click the map elsewhere.' : 'Click the map where the Place is.'}
      </p>
      <CoordinateField
        label="Latitude"
        name="latitude"
        value={point?.latitude ?? null}
        onChange={(latitude) => setPicking({ point: { latitude, longitude: point?.longitude ?? NaN } })}
      />
      <CoordinateField
        label="Longitude"
        name="longitude"
        value={point?.longitude ?? null}
        onChange={(longitude) => setPicking({ point: { latitude: point?.latitude ?? NaN, longitude } })}
      />
    </fieldset>
  );
}

/**
 * One coordinate. It keeps what is typed as text, so "60." or "60.10" stay as typed,
 * and takes a new value only when the map moves the point to a different number.
 */
function CoordinateField({
  label,
  name,
  value,
  onChange,
}: {
  label: string;
  name: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState(value === null || Number.isNaN(value) ? '' : String(value));
  const [shown, setShown] = useState(value);
  if (value !== shown && !(Number.isNaN(value) && Number.isNaN(shown))) {
    // The map moved the point: show its number unless the text already says it.
    setShown(value);
    if (Number(typed) !== value) setTyped(value === null || Number.isNaN(value) ? '' : String(value));
  }
  return (
    <label className="coordinate">
      {label}
      <input
        name={name}
        inputMode="decimal"
        autoComplete="off"
        required
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          const number = event.target.value.trim() === '' ? NaN : Number(event.target.value);
          setShown(number);
          onChange(number);
        }}
      />
    </label>
  );
}
