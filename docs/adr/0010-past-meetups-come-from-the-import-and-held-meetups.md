# ADR-0010: Past meetups come from the import and from held Meetups

- **Status:** accepted
- **Date:** 2026-11-27
- **Amends:** [ADR-0009](0009-organizers-approve-participant-changes.md), which
  let a Participant submit a new Past meetup; and the "how a held Meetup relates
  to a Past meetup is decided then" line in `CONTEXT.md`

## Context

ADR-0009 listed a new Past meetup among the things a Participant may submit for
an Organizer's approval. Thinking about where Past meetups really come from
showed that Participants have no part in it:

- the club's history up to now arrives once, from the WhatsApp export
  ([ADR-0006](0006-cold-start-from-whatsapp-export.md));
- after that, every meetup is set by the Organizers together, as a **Meetup**,
  and a Meetup that has taken place is exactly what a Past meetup records.

A Participant adding a Past meetup would only ever duplicate one of these two
sources, and would give Organizers one more kind of submission to review.

## Decision

- **Participants do not add Past meetups.** There is no pending Past meetup.
- Past meetups come from:
  - the **import** from the WhatsApp export, once, at the start;
  - **held Meetups**: a Meetup becomes a Past meetup by itself once its date has
    passed. No one has to confirm that it took place.
  - an **Organizer adding one by hand**, for a past meetup the import missed.
- An **Organizer may delete** a Past meetup, for example one that was cancelled
  because of the weather. This is how a wrong automatic Past meetup is put right.
- How a held Meetup is stored as a Past meetup (a copied row, or one record
  whose date has passed) is decided when Meetups are built.

## Consequences

- `past_meetups` has no status column: every row is public. Only Organizers
  will be able to write to it (row-level security, when writes arrive).
- Organizers have one kind of submission less to review.
- A cancelled Meetup shows in the history until an Organizer deletes it. The
  club accepted this in exchange for not confirming every meetup by hand.
- If Participants later need to report a missed meetup, this can be reopened;
  the club considered this unlikely to be needed.
