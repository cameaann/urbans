'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Point } from '@/lib/place-library';
import { addressAt, pointOfAddress } from '@/lib/map-search-client';
import { MIN_SEARCH_LENGTH, type MapSuggestion } from '@/lib/place-search';
import { useMovePoint } from '../point-picker';

/** How long the marker has to stay put before its address is looked up, so a drag asks once. */
const MARKER_PAUSE_MS = 400;
/** How long typing in the address has to pause before it is looked up on the map. */
const TYPING_PAUSE_MS = 800;

/**
 * What the form knows about the address and the point:
 * - 'idle': nothing to say;
 * - 'checking': an address typed is being looked up; saving waits for it;
 * - 'not-found': no place on the map has the address typed, so the point stays;
 * - 'unavailable': the map search is not answering, so the point stays;
 * - 'from-map': the address was filled in from the point, for the person to check.
 */
export type AddressStatus = 'idle' | 'checking' | 'not-found' | 'unavailable' | 'from-map';

/**
 * The address field and the point follow each other: a point set on the map puts its
 * address into the field, and an address typed moves the point, but only to a place on
 * that street with that number (pointOfAddress), never to a loose match. The last one
 * changed wins. A place picked in the search brings both.
 */
export function useLinkedAddress(
  addressField: RefObject<HTMLInputElement | null>,
  initial: { point: Point | null; address?: string | null },
): {
  onMoved: (point: Point) => void;
  onFound: (suggestion: MapSuggestion) => void;
  onAddressInput: () => void;
  status: AddressStatus;
  /** True while an address typed is looked up: saving now would pair it with the old point. */
  checking: boolean;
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
    pending.current = {
      stop,
      timer: setTimeout(() => {
        work(stop.signal).catch(() => {
          // A newer change took over: it says what is going on. Otherwise the search failed.
          if (!stop.signal.aborted) setStatus('unavailable');
        });
      }, ms),
    };
  };
  const setAddress = (address: string | null): boolean => {
    if (!addressField.current || !address) return false;
    addressField.current.value = address;
    return true;
  };

  const onMoved = (point: Point) => {
    setStatus('idle');
    later(MARKER_PAUSE_MS, async (signal) => {
      if (setAddress(await addressAt(point, { signal }))) setStatus('from-map');
    });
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
      setStatus('idle');
      return;
    }
    setStatus('checking');
    later(TYPING_PAUSE_MS, async (signal) => {
      const point = await pointOfAddress(text, { signal });
      if (!point) {
        setStatus('not-found');
        return;
      }
      setStatus('idle');
      movePoint(point);
    });
  };

  useEffect(() => {
    // Opened at a spot clicked on the map, or editing a Place with no address yet:
    // the point is known, so its address can be found at once, to be checked.
    if (initial.point && !initial.address) onMoved(initial.point);
    return cancel;
    // Only when the form opens: later points and addresses come from the person.
  }, []);

  return { onMoved, onFound, onAddressInput, status, checking: status === 'checking' };
}

/**
 * The line under the address field. Editing a Place, the task is the address itself and
 * the marker can't be moved on the map, so the line says only what the person must know.
 */
export function addressHint(status: AddressStatus, { editing = false } = {}): string {
  if (editing) {
    switch (status) {
      case 'checking':
        return 'Checking the address…';
      case 'not-found':
        return 'This address was not found on the map. If you save it, the Place stays where it is on the map.';
      case 'unavailable':
        return 'The address could not be checked just now. If you save it, the Place stays where it is on the map.';
      case 'from-map':
        return 'Filled in from the map. Check it.';
      default:
        return '';
    }
  }
  switch (status) {
    case 'checking':
      return 'Checking the address…';
    case 'not-found':
      return 'This address was not found on the map. Drag the marker to the place instead.';
    case 'unavailable':
      return 'The address could not be checked just now. Drag the marker to the place instead.';
    case 'from-map':
      return 'Filled in from the map. Check it, or drag the marker.';
    default:
      return 'Change the address to move the marker, or drag the marker on the map.';
  }
}
