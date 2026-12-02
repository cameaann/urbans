'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Point } from '@/lib/place-library';
import { addressAt, searchTheMap, MIN_SEARCH_LENGTH, type MapSuggestion } from '@/lib/place-search';
import { useMovePoint } from '../point-picker';

/** How long the marker has to stay put before its address is looked up, so a drag asks once. */
const MARKER_PAUSE_MS = 400;
/** How long typing in the address has to pause before the marker follows it. */
const TYPING_PAUSE_MS = 800;

/** What the address field says about the marker, under the field. */
export type AddressStatus = 'idle' | 'not-found';

/**
 * The address field and the marker follow each other: moving the marker on the map puts
 * the address there into the field, and typing an address moves the marker to it. The
 * last one changed wins. A place picked in the search brings both.
 */
export function useLinkedAddress(
  addressField: RefObject<HTMLInputElement | null>,
  initial: { point: Point | null; address?: string | null },
): {
  onMoved: (point: Point) => void;
  onFound: (suggestion: MapSuggestion) => void;
  onAddressInput: () => void;
  status: AddressStatus;
} {
  const movePoint = useMovePoint();
  const [status, setStatus] = useState<AddressStatus>('idle');
  // One lookup at a time, either way: a newer change makes an older answer out of date.
  const pending = useRef<{ timer?: ReturnType<typeof setTimeout>; stop?: AbortController }>({});

  const cancel = () => {
    clearTimeout(pending.current.timer);
    pending.current.stop?.abort();
  };
  const later = (ms: number, work: (signal: AbortSignal) => Promise<void>) => {
    cancel();
    const stop = new AbortController();
    // If the search service is not answering, the person types or drags it themselves.
    pending.current = { stop, timer: setTimeout(() => work(stop.signal).catch(() => {}), ms) };
  };
  const setAddress = (address: string | null) => {
    if (addressField.current && address) addressField.current.value = address;
  };

  const onMoved = (point: Point) => {
    setStatus('idle');
    later(MARKER_PAUSE_MS, async (signal) => setAddress(await addressAt(point, { signal })));
  };

  const onFound = (suggestion: MapSuggestion) => {
    cancel();
    setStatus('idle');
    setAddress(suggestion.address);
  };

  const onAddressInput = () => {
    const text = addressField.current?.value.trim() ?? '';
    if (text.length < MIN_SEARCH_LENGTH) {
      cancel();
      return;
    }
    later(TYPING_PAUSE_MS, async (signal) => {
      const [best] = await searchTheMap(text, { signal });
      if (!best) {
        setStatus('not-found');
        return;
      }
      setStatus('idle');
      movePoint(best.point);
    });
  };

  useEffect(() => {
    // Opened at a spot clicked on the map, or editing a Place with no address yet:
    // the point is known, so its address can be found at once.
    if (initial.point && !initial.address) onMoved(initial.point);
    return cancel;
    // Only when the form opens: later points and addresses come from the person.
  }, []);

  return { onMoved, onFound, onAddressInput, status };
}

/**
 * The line under the address field. Editing a Place, the marker cannot be moved on the
 * map, so the line does not suggest it.
 */
export function addressHint(status: AddressStatus, { editing = false } = {}): string {
  if (editing) {
    return status === 'not-found'
      ? 'This address was not found on the map, so the marker stays where it was. Check the address.'
      : 'Change the address to move the marker.';
  }
  return status === 'not-found'
    ? 'This address was not found on the map. Drag the marker to the place instead.'
    : 'Change the address to move the marker, or drag the marker on the map.';
}
