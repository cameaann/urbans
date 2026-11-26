# ADR-0003: Leaflet with OpenStreetMap tiles

- **Status:** accepted
- **Date:** 2026-11-26

## Context

The map is the core of the app, but the load it carries is small: on the order of
30 Places in one metropolitan area, shown as markers, with a detail view. There
is no routing, no clustering of thousands of points, no offline requirement.

The project will also have idle periods of months. A dependency that needs an API
key tied to a payment method can quietly break or start costing money during one
of them.

## Decision

Use **Leaflet with raster tiles from OpenStreetMap**.

## Consequences

- No API key, no billing account, no usage ceiling to monitor. The map keeps
  working after six months of nobody touching the project.
- Plain raster tiles look less polished than vector basemaps.
- Leaflet is not React-native; it needs a thin wrapper and care with server
  rendering, since it touches `window` on load.
- If the point count or the styling needs ever grow, moving to MapLibre is a
  contained change: the marker and detail logic doesn't depend on the tile source.

## Alternatives considered

- **Mapbox** — rejected: the best-looking option, but requires a key and a card
  on file for a map showing 30 markers.
- **MapLibre with vector tiles** — rejected for now: more flexible and prettier,
  but the tiles still have to come from some provider, which reintroduces the key.
