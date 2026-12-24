# ADR-0012: Map search with Photon

- **Status:** superseded by [ADR-0014](0014-map-search-with-digitransit.md)
- **Date:** 2026-12-01

## Context

To add a Place, a person has to put its point on the map. People don't know the
latitude and longitude of the places they sketch at, and scrolling and zooming
the map to find a building is slow, worst of all on a phone. They know the
place's name, or a street or a park near it.

So the form for a Place has a search field that suggests places while the
person types. Picking one takes the map there and puts the marker on it. The
person can then drag the marker to adjust it, or click elsewhere. Typing
coordinates is not offered at all.

The map already uses OpenStreetMap tiles with no API key
([ADR-0003](0003-leaflet-with-openstreetmap-tiles.md)), for the same reason
that applies here: the project has idle months, and a key tied to a card can
quietly break or start costing money.

## Decision

- Search with **Photon** (photon.komoot.io), a search over OpenStreetMap data
  made for suggestions while typing. It needs no key and allows browser calls
  from any site.
- The browser calls it directly as the person types, after a short pause and
  only from three letters on. Answers are limited to the Helsinki metropolitan
  area, where the club meets. All of this is in `src/lib/place-search.ts`.
- The search only suggests a point and an address. Both are saved with the
  Place as the person leaves them in the form, which they can correct; nothing
  else from the search service is stored.
- When the point is set on the map itself (a click, a drag), the form asks the
  same service for the address at that point (its reverse search), so the
  address is filled in either way.

## Consequences

- No key, no billing account. The search uses the same OpenStreetMap data as the
  map, so a place found sits where the map shows it.
- The public Photon server is offered for fair use, with no guarantee. The
  club's use (a few Organizers adding a Place now and then) is far inside that.
  If the server is down or slow, the field says so, and clicking the map still
  works.
- What a person types in the search, and their IP address, reach komoot, which
  runs the server, and so do the points whose address is looked up. Only a
  place's name or address, or a point, is sent: no account or personal data.
- The quality of names depends on OpenStreetMap. Well-known places are found
  by their names; a smaller one may have to be found by its street.
- Moving to another search service, or to a self-hosted Photon, is a change to
  one module.

## Alternatives considered

- **Nominatim** (OpenStreetMap's own search) — rejected: its usage policy
  forbids suggestions while typing on the public server. Searching only on a
  button press would work, but is slower to use.
- **Mapbox, Google Places, MapTiler** — rejected: better at business names, but
  they need a key and an account, which
  [ADR-0003](0003-leaflet-with-openstreetmap-tiles.md) avoids.
- **Typing coordinates** — the first version had these fields; rejected, since
  people don't know coordinates and the fields only got in the way.
