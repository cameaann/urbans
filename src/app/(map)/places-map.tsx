'use client';

import dynamic from 'next/dynamic';
import type { MapPlace } from '@/lib/place-library';

// Leaflet touches `window` on load, so the map is never server-rendered (ADR-0003).
const LeafletMap = dynamic(() => import('./leaflet-map'), {
  ssr: false,
  loading: () => <div className="map" aria-busy="true" />,
});

/** `canAddPlaces`: a click on the map offers to add a Place at that spot. */
export function PlacesMap({ places, canAddPlaces }: { places: MapPlace[]; canAddPlaces: boolean }) {
  return <LeafletMap places={places} canAddPlaces={canAddPlaces} />;
}
