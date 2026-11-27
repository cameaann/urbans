'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { MapPlace } from '@/lib/place-library';

const HELSINKI: L.LatLngTuple = [60.1699, 24.9384];

export default function LeafletMap({ places }: { places: MapPlace[] }) {
  const container = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current).setView(HELSINKI, 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    for (const place of places) {
      // Circle markers need no image files, which bundlers tend to break.
      L.circleMarker([place.latitude, place.longitude], { radius: 9, weight: 2, fillOpacity: 0.8 })
        .bindTooltip(place.name)
        .on('click', () => router.push(`/places/${place.id}`))
        .addTo(map);
    }

    return () => {
      map.remove();
    };
  }, [places, router]);

  return <div ref={container} className="map" />;
}
