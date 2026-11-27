'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { MapPlace } from '@/lib/place-library';
import { TileSwitcher, useTileOption } from './map-tiles-prototype';

const DEFAULT_VIEW = { center: [60.1699, 24.9384] as L.LatLngTuple, zoom: 12 };
const VIEW_KEY = 'urbans:map-view';

type View = { center: L.LatLngTuple; zoom: number };

// The reader's last view, so coming back from a Place page keeps their zoom and position.
function savedView(): View {
  try {
    const raw = sessionStorage.getItem(VIEW_KEY);
    if (raw) {
      const view = JSON.parse(raw) as View;
      if (Array.isArray(view.center) && view.center.length === 2 && typeof view.zoom === 'number') return view;
    }
  } catch {
    // Storage unavailable or malformed: fall back to the default view.
  }
  return DEFAULT_VIEW;
}

function saveView(map: L.Map) {
  const { lat, lng } = map.getCenter();
  try {
    sessionStorage.setItem(VIEW_KEY, JSON.stringify({ center: [lat, lng], zoom: map.getZoom() }));
  } catch {
    // Not saving the view is harmless.
  }
}

const MARKER: L.CircleMarkerOptions = { radius: 9, weight: 2, fillOpacity: 0.8 };
const OPEN_MARKER: L.CircleMarkerOptions = { radius: 13, weight: 4, fillOpacity: 1, color: '#b4383a' };
const MARGIN = 24;

/** How much of the map's bottom and right edges the open panel covers, in pixels. */
function uncoveredPadding(): L.PointTuple {
  const panel = document.querySelector('.panel')?.getBoundingClientRect();
  if (!panel) return [MARGIN, MARGIN];
  // Desktop: a narrow panel on the right. Phone: a sheet along the bottom.
  if (panel.width < window.innerWidth / 2) return [window.innerWidth - panel.left + MARGIN, MARGIN];
  return [MARGIN, window.innerHeight - panel.top + MARGIN];
}

export default function LeafletMap({ places }: { places: MapPlace[] }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const router = useRouter();
  const openId = usePathname().match(/^\/places\/([^/]+)$/)?.[1] ?? null;

  const tiles = useTileOption();

  // PROTOTYPE: the tile layer follows the chosen option.
  useEffect(() => {
    if (!map) return;
    const layer = L.tileLayer(tiles.url, {
      maxZoom: tiles.maxZoom,
      attribution: tiles.attribution,
      subdomains: tiles.subdomains ?? 'abc',
    }).addTo(map);
    map.setMaxZoom(tiles.maxZoom);
    return () => {
      layer.remove();
    };
  }, [map, tiles]);

  // The map itself is created once; markers below follow `places`.
  useEffect(() => {
    if (!container.current) return;
    const view = savedView();
    const created = L.map(container.current).setView(view.center, view.zoom);
    created.on('moveend', () => saveView(created));
    setMap(created);

    return () => {
      created.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    const markers = L.layerGroup().addTo(map);
    for (const place of places) {
      // Leaflet inserts string tooltip content as HTML; a text-only element keeps
      // a Place name from ever being read as markup.
      const label = document.createElement('span');
      label.textContent = place.name;
      const style = place.id === openId ? OPEN_MARKER : MARKER;
      // Circle markers need no image files, which bundlers tend to break.
      L.circleMarker([place.latitude, place.longitude], style)
        .bindTooltip(label)
        .on('click', () => router.push(`/places/${place.id}${window.location.search}`))
        .addTo(markers);
    }
    return () => {
      markers.remove();
    };
  }, [map, places, router, openId]);

  // Bring the open Place into the part of the map the panel does not cover.
  useEffect(() => {
    const open = places.find((place) => place.id === openId);
    if (!map || !open) return;
    map.panInside([open.latitude, open.longitude], {
      paddingTopLeft: [MARGIN, MARGIN],
      paddingBottomRight: uncoveredPadding(),
    });
  }, [map, places, openId]);

  // The markers are for pointer and touch; the Place list on the page is the
  // keyboard and screen-reader way to the same Places.
  return (
    <>
      <div ref={container} className="map" role="region" aria-label="Map of Places" />
      <TileSwitcher current={tiles} />
    </>
  );
}
