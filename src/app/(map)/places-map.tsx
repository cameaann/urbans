'use client';

import dynamic from 'next/dynamic';
import type { MapPlace } from '@/lib/place-library';

// Leaflet touches `window` on load, so the map is never server-rendered (ADR-0003).
const LeafletMap = dynamic(() => import('./leaflet-map'), {
  ssr: false,
  loading: () => <div className="map" aria-busy="true" />,
});

export function PlacesMap({ places }: { places: MapPlace[] }) {
  return <LeafletMap places={places} />;
}
