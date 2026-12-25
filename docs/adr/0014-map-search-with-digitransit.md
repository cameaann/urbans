# ADR-0014: Map search with Digitransit

- **Status:** accepted; supersedes [ADR-0012](0012-map-search-with-photon.md)
- **Date:** 2026-12-24

## Context

The map search ran on the public Photon server, called from the browser with no
key ([ADR-0012](0012-map-search-with-photon.md)). In December 2026 it stopped
answering while a Place was being added. Photon's maintainer
[says](https://github.com/komoot/photon/issues/1170) the server is under heavy
load, that automatic blocking of addresses has been tightened, and that people
should think about alternatives. Trying the search a dozen times in a minute was
enough for it to stop answering, and typing a few names does much the same.

## Decision

- Search with **Digitransit's geocoding API**, run by HSL, Fintraffic and
  Waltti for Finnish journey planners. It has suggestions while typing, search
  by address, and the address at a point. It covers Finland, from OpenStreetMap,
  the national address register and the National Land Survey.
- It needs a key, which is free. The key stays on the server, in
  `DIGITRANSIT_API_KEY`: the browser asks our own `/map-search` route, and the
  route asks Digitransit.
- The route answers only people who are signed in, as the Place forms are, so
  nobody else can use up the key's quota.
- The form behaves as before: a pause before each search, three letters or more,
  and only around Helsinki. Stops, stations and city bikes are left
  out, and so are single house numbers until a number is typed: they would fill the
  list before the places.

## Consequences

- What a person types reaches Digitransit from our server, so their IP address
  no longer goes to the search service.
- There is a key to look after. Without it, or if it is revoked, the field says
  the search is not answering, and clicking the map still works.
- The terms ask for attribution, so the corner of the map shows "Search ©
  Digitransit" with the year, next to the OpenStreetMap credit.
- The kind of place ("Park", "Museum") is no longer shown next to a suggestion:
  the service gives only a coarse, undocumented category.
- The suggestions know mostly Finnish names. When they find nothing, the route
  asks the service's full search, which knows many English ones ("Suomenlinna
  Church", "Helsinki Cathedral"), and keeps only its confident answers. Some
  English names are still not found, such as "Central Library Oodi"; "Oodi" is.
- Local development needs a key of its own for the search; everything else runs
  without one.

## Alternatives considered

- **Staying on Photon, asking less often** — rejected: the maintainer advises
  against relying on the public server.
- **Our own Photon server** — rejected: a server to pay for and look after, for a
  few searches a week.
- **Calling Digitransit from the browser** — rejected: every visitor could read
  the key.
- **Nominatim, Mapbox, Google Places, MapTiler** — rejected for the reasons in
  ADR-0012.
