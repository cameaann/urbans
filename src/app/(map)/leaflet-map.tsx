'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { MapPlace } from '@/lib/place-library';
import { newPlacePath } from '@/lib/point-link';
import { usePointPicking } from './point-picker';

const DEFAULT_VIEW = { center: [60.1699, 24.9384] as L.LatLngTuple, zoom: 12 };
const VIEW_KEY = 'urbans:map-view';

type View = { center: L.LatLngTuple; zoom: number };

// The reader's last view, so coming back from a Place page keeps their zoom and position.
function savedView(): View {
  try {
    const raw = sessionStorage.getItem(VIEW_KEY);
    if (raw) {
      const view = JSON.parse(raw) as View;
      // Every value must be a real number: Leaflet throws on null or NaN, and the map would not show.
      if (
        Array.isArray(view.center) &&
        view.center.length === 2 &&
        view.center.every(Number.isFinite) &&
        Number.isFinite(view.zoom)
      ) {
        return view;
      }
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
// Space kept clear at the top of the map when bringing a point into view: below the account
// and "Add a Place" controls over the map.
const TOP_CLEAR = 64;
// The pin stands above its point (PICKED_ICON's iconAnchor), so its point needs this much more room above.
const PIN_HEIGHT = 36;
const OPEN_PADDING: L.PointTuple = [MARGIN, TOP_CLEAR];
const PIN_PADDING: L.PointTuple = [MARGIN, TOP_CLEAR + PIN_HEIGHT];
/** How close the map comes to a place found by search: street level, so the spot is clear. */
const FOUND_ZOOM = 17;
/** Longer than the gap between the two clicks of a double-click, which zooms instead. */
const DOUBLE_CLICK_MS = 300;

// The point being picked: a pin drawn in CSS (globals.css), since Leaflet's own marker
// images break in bundlers. Its tip, at the bottom centre, is the point.
const PICKED_ICON = L.divIcon({ className: 'picked-point', html: '<span></span>', iconSize: [28, PIN_HEIGHT], iconAnchor: [14, PIN_HEIGHT] });

// A pending Place: a round marker of its own colour with a clock (globals.css), so its author
// and Organizers see at once that it waits for approval. Fixed markup, no Place data in it.
const CLOCK_SVG =
  '<svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

function pendingIcon(open: boolean): L.DivIcon {
  const size = open ? 34 : 26;
  return L.divIcon({
    className: open ? 'pending-marker open' : 'pending-marker',
    html: CLOCK_SVG,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/**
 * Up to this width the panel is a sheet along the bottom; wider, it stands on the right.
 * Keep it the same as the `max-width: 760px` media query for `.panel` in globals.css.
 */
const BOTTOM_SHEET_QUERY = '(max-width: 760px)';

/** How much of the map's bottom and right edges the open panel covers, in pixels. */
function uncoveredPadding(): L.PointTuple {
  const panel = document.querySelector('.panel')?.getBoundingClientRect();
  if (!panel) return [MARGIN, MARGIN];
  // Asked the same way the stylesheet decides it: the panel's own width cannot tell, since
  // the 440px panel on the right is wider than half of a window just over 760px.
  if (window.matchMedia(BOTTOM_SHEET_QUERY).matches) return [MARGIN, window.innerHeight - panel.top + MARGIN];
  return [window.innerWidth - panel.left + MARGIN, MARGIN];
}

export default function LeafletMap({ places, canAddPlaces }: { places: MapPlace[]; canAddPlaces: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const router = useRouter();
  // A Place page, or its edit page: either way that Place is the open one. Only an id
  // counts, so /places/new and /places/not-visited open none.
  const openId = usePathname().match(/^\/places\/([0-9a-f-]{36})(?:\/edit)?$/i)?.[1] ?? null;
  const { picking, point, movable, jump, centre, setPoint } = usePointPicking();

  // The map itself is created once; markers below follow `places`.
  useEffect(() => {
    if (!container.current) return;
    const view = savedView();
    const created = L.map(container.current).setView(view.center, view.zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(created);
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
      label.textContent = place.status === 'pending' ? `${place.name} (waiting for approval)` : place.name;
      const open = place.id === openId;
      // While a point is being picked, the map hears a click on a marker too, so the point
      // goes there. Otherwise the click only opens the Place: it must not also drop a pin.
      // Circle markers and CSS-drawn icons need no image files, which bundlers tend to break.
      const marker =
        place.status === 'pending'
          ? L.marker([place.latitude, place.longitude], {
              icon: pendingIcon(open),
              keyboard: false,
              bubblingMouseEvents: picking,
            })
          : L.circleMarker([place.latitude, place.longitude], { ...(open ? OPEN_MARKER : MARKER), bubblingMouseEvents: picking });
      marker
        .bindTooltip(label)
        // While a point is being picked, a click on a marker picks the point instead of leaving the form.
        .on('click', () => {
          if (!picking) router.push(`/places/${place.id}`);
        })
        .addTo(markers);
    }
    return () => {
      markers.remove();
    };
  }, [map, places, router, openId, picking]);

  // When no form is open, a click on the map drops a pin there for someone who may add
  // Places, with a button to add one at that spot. Another click moves the pin; closing
  // its bubble takes it away. Opening a form (picking) takes it away too.
  useEffect(() => {
    if (!map || picking || !canAddPlaces) return;
    let pin: L.Marker | null = null;
    // A double-click zooms in, and Leaflet reports each of its two clicks as a click too.
    // So a click drops the pin only after a pause that no second click interrupted.
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const later = (event: L.LeafletMouseEvent) => {
      clearTimeout(waiting);
      waiting = setTimeout(() => drop(event), DOUBLE_CLICK_MS);
    };
    const notThisTime = () => clearTimeout(waiting);
    const drop = (event: L.LeafletMouseEvent) => {
      pin?.remove();
      const { lat, lng } = event.latlng;
      // Built as elements, not an HTML string: nothing here is ever read as markup.
      const bubble = document.createElement('div');
      bubble.className = 'pin-bubble';
      const add = document.createElement('button');
      add.type = 'button';
      add.textContent = 'Add a Place here';
      add.addEventListener('click', () => router.push(newPlacePath({ latitude: lat, longitude: lng })));
      bubble.append(add);
      const dropped = L.marker(event.latlng, { icon: PICKED_ICON, keyboard: false, title: 'A spot on the map' })
        .addTo(map)
        .bindPopup(bubble, { offset: [0, -30], closeButton: true })
        .openPopup();
      dropped.on('popupclose', () => dropped.remove());
      pin = dropped;
    };
    map.on('click', later);
    map.on('dblclick', notThisTime);
    return () => {
      clearTimeout(waiting);
      map.off('click', later);
      map.off('dblclick', notThisTime);
      pin?.remove();
    };
  }, [map, picking, canAddPlaces, router]);

  // While a form is picking a point, a click on the map puts it there. Not while a Place is
  // edited: a stray click must not move it; its point follows only the address typed.
  useEffect(() => {
    if (!map || !picking || !movable) return;
    const container = map.getContainer();
    container.classList.add('map-picking');
    const pick = (event: L.LeafletMouseEvent) => setPoint({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    map.on('click', pick);
    return () => {
      map.off('click', pick);
      container.classList.remove('map-picking');
    };
  }, [map, picking, movable, setPoint]);

  // The form asked for the point in the middle of what the map shows, which is the
  // keyboard's way to place it: the part not covered by the panel, not the map's own centre.
  useEffect(() => {
    if (!map || centre === 0) return;
    const size = map.getSize();
    const [right, bottom] = uncoveredPadding();
    const middle = L.point((MARGIN + size.x - right) / 2, (MARGIN + size.y - bottom) / 2);
    const { lat, lng } = map.containerPointToLatLng(middle);
    setPoint({ latitude: lat, longitude: lng });
    // Only when asked again: moving the map must not move the point.
  }, [map, centre]);

  const latitude = point?.latitude ?? NaN;
  const longitude = point?.longitude ?? NaN;

  // After a search, go to the place found and zoom in close enough to see where the
  // marker stands: it may be far outside the view. Runs before the marker effect below,
  // which then only nudges the point out from under the panel.
  useEffect(() => {
    if (!map || jump === 0 || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    map.setView([latitude, longitude], Math.max(map.getZoom(), FOUND_ZOOM), { animate: false });
    map.panInside([latitude, longitude], { paddingTopLeft: PIN_PADDING, paddingBottomRight: uncoveredPadding() });
    // Only on a new search result: a click or a drag must not move the map.
  }, [map, jump]);

  // The picked point, as a marker; it can be dragged only while the map may move the point.
  useEffect(() => {
    // Before the first click or search there is no point; Leaflet throws on NaN.
    if (!map || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    const marker = L.marker([latitude, longitude], {
      icon: PICKED_ICON,
      draggable: movable,
      keyboard: false,
      title: movable ? 'The point being picked; drag to move it' : 'The Place; change its address to move it',
    }).addTo(map);
    marker.on('dragend', () => {
      const { lat, lng } = marker.getLatLng();
      setPoint({ latitude: lat, longitude: lng });
    });
    map.panInside(marker.getLatLng(), { paddingTopLeft: PIN_PADDING, paddingBottomRight: uncoveredPadding() });
    return () => {
      marker.remove();
    };
  }, [map, latitude, longitude, movable, setPoint]);

  // Bring the open Place into the part of the map the panel does not cover. While a form is
  // open, the pin stands on the point and the pin's own effect brings it into view, with room
  // for the pin; a second pan here would cut that one short.
  useEffect(() => {
    const open = places.find((place) => place.id === openId);
    if (!map || !open || picking) return;
    map.panInside([open.latitude, open.longitude], {
      paddingTopLeft: OPEN_PADDING,
      paddingBottomRight: uncoveredPadding(),
    });
  }, [map, places, openId, picking]);

  // The markers are for pointer and touch; the Place list on the page is the
  // keyboard and screen-reader way to the same Places.
  return <div ref={container} className="map" role="region" aria-label="Map of Places" />;
}
