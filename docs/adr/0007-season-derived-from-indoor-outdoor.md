# ADR-0007: Season is derived from indoor/outdoor, not stored

- **Status:** accepted
- **Date:** 2026-11-26
- **Amends:** [ADR-0004](0004-nullable-place-attributes.md)

## Context

[ADR-0004](0004-nullable-place-attributes.md) listed six Place attributes, one
of them `season`, each `true`, `false` or `null`.

How the club actually works: the outdoor season runs, as a rule, from May to the
end of September. In the cold part of the year the club meets indoors only. So
whether a Place suits a given time of year follows from whether it is indoors or
outdoors. It is not a separate fact that someone has to find out and enter.

The Place card prototype (branch `prototype/place-attributes-ui`) showed the
same thing from the other side: asking "Which season does it suit?" next to
"Is it indoor or outdoor?" asks one question twice.

Two attributes also turned out not to be yes/no: `indoor/outdoor` and `season`
take named values, not `true` or `false`.

## Decision

- `season` is **not stored** on a Place. It is computed: an indoor Place suits
  **all year**, an outdoor Place suits **May to September**. If `indoor/outdoor`
  is `null`, the season is unknown too.
- The months of the outdoor season are a **club rule**, kept in one place in the
  code, not per Place.
- A Place therefore has **five** stored attributes: `indoor/outdoor`,
  `rain shelter`, `somewhere to sit`, `toilet or cafe nearby`,
  `transport stop`. Each is still independently nullable, as ADR-0004 decided.
- `indoor/outdoor` has the values `indoor`, `outdoor` or `null`. The other four
  are `true`, `false` or `null`.

## Consequences

- One less question for Participants to answer, and no way for season and
  indoor/outdoor to contradict each other.
- Outside May–September an outdoor Place can be marked "out of season now"
  on its card and left out of suggestions, with no extra data.
- Filling in `indoor/outdoor` on an imported Place also settles its season.
- The rule is "as a rule". An outdoor Place the club also uses in winter can't
  be expressed yet. If such Places turn up, add a separate per-Place exception
  (for example "suits winter too") rather than bringing `season` back as a
  free attribute.
- A Place with both indoor and outdoor parts has no value of its own yet; it
  is entered as whichever part the club uses.
