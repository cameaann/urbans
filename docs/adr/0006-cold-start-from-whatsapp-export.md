# ADR-0006: Cold start from a WhatsApp export, kept out of the repository

- **Status:** accepted
- **Date:** 2026-11-26

## Context

An empty map is useless: until the library holds 20–30 Places, an organizer has
no reason to open the app. The club's history of places and dates exists, but
only as years of announcements in a WhatsApp group and captions on Instagram.

WhatsApp exports a chat natively — "Export chat" without media gives a `.txt`
file on Android, or a `.zip` containing `_chat.txt` on iPhone. Instagram's
"Download your information" returns JSON with posts, captions and dates, but
only for an account one can log into; the club account may not be available.

A group chat export contains every member's messages and phone numbers. This
repository is public.

## Decision

Seed the library from the **WhatsApp export**, parsed by an agent into a draft
list of Places and Past meetup dates for human review. Use the Instagram export only
if access to the club account exists; don't chase it.

The export file **never enters the repository**. It stays in a local directory
outside the working tree, with `*_chat.txt` and `whatsapp-export/` in
`.gitignore` as a second line of defence. Only the reviewed result is committed —
place names and dates, with no member names, phone numbers or message text.

## Consequences

- The map opens with real history instead of nothing, and "where haven't we been
  for a while" works from day one.
- The import yields names and dates only. The Place attributes from
  [ADR-0004](0004-nullable-place-attributes.md) stay `null` and get filled in by
  hand, which is precisely why they are nullable.
- Parsing years of informal announcements is a natural task for an agent and
  doubles as practice with the agent workflow, which is an explicit goal of the
  project.
- A human must review the draft before it is committed; the parse will be
  imperfect and will contain personal data if nobody looks.
- The reviewed list is loaded by `npm run db:seed-places` (issue #6), which may be
  run again as the list grows. It matches an **approved** Place by name, ignoring
  capital letters and extra spaces, and leaves
  it as it is, point included, because people may have edited it since; a Past
  meetup is matched by Place and date. Each Place it adds or matches remembers
  its list entry (`seed_key`, issue #18), so a later run still finds it after an
  Organizer renames or moves it, instead of adding a copy under the old name. A pending Place of the same name is not
  matched: the seeded Place is added as a duplicate, to be merged by an Organizer.
  Seeded Places are approved at once, like an Organizer's own changes
  ([ADR-0009](0009-organizers-approve-participant-changes.md)).
