# ADR-0004: Place attributes are nullable per attribute

- **Status:** accepted, amended by [ADR-0007](0007-season-derived-from-indoor-outdoor.md) (season is derived, five attributes remain)
- **Date:** 2026-11-26

## Context

A Place carries six structured attributes that decide whether it suits a
sketching session: indoor/outdoor, rain shelter, somewhere to sit, toilet or
cafe nearby, transport stop, season.

Most Places will enter the library through the WhatsApp import
([ADR-0006](0006-cold-start-from-whatsapp-export.md)), which yields a name and a
date but none of these attributes. Knowledge about a Place also arrives
piecemeal afterwards: someone remembers the tram stop but not whether there is a
toilet.

If an attribute were a plain boolean, every imported Place would read as "no rain
shelter" — a statement the data does not support and which is often false.

## Decision

Each attribute is **independently nullable**: `true`, `false`, or `null` meaning
"not established yet". There is no single per-Place "complete / incomplete" flag.

## Consequences

- An imported Place honestly shows what is unknown about it instead of asserting
  absence.
- Contributing is incremental: a Participant can fill in one attribute and leave
  the rest, which is what will actually happen. A single completeness flag would
  demand all six at once, and the likely outcome is none.
- "This Place is missing information" becomes a small, concrete task for
  Participants almost for free.
- Every read path has to handle three states, and the UI needs a visual
  distinction between "no" and "unknown" — a real cost, accepted.
- Attributes that resist formalisation (light, shade, time of day) stay in the
  free-text description rather than becoming more nullable columns.
