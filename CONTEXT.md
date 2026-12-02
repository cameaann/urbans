# Context: urbans

## What this is

A web app for the **Helsinki Urban Sketchers** club — the local chapter of the
international Urban Sketchers community, which runs regular free and open
sketching meetups across the Helsinki metropolitan area, sometimes co-hosted
with institutions such as HAM.

The core of the app is a **map of places to sketch**. Everything else is built
around it.

## Why it exists

The club already has channels and the app does not replace them. Conversation
happens in WhatsApp; announcements go to WhatsApp, Facebook and Instagram.
What those channels lose is:

- announcements sink in the chat and can't be found afterwards
- the locations of past meetups are not recoverable
- drawings are tied to neither a place nor a meetup

The strongest pain belongs to the **organizers**: there are few of them, and
each time they have to pick a place, write an announcement, and avoid losing
newcomers.

## Non-goals

- Replacing WhatsApp as the place where the club talks. Discussion stays there.
- Replacing Instagram as the club's public face.
- Competing with general-purpose event platforms on calendar features.
- Any form of API integration with WhatsApp, Facebook or Instagram.
  See [ADR-0005](docs/adr/0005-no-api-integrations-with-club-channels.md).

## Language

English only — both the app and this repository. The club is an international
community and writes all of its announcements in English, so the app carries no
internationalisation layer. README, issues, commit messages, ADRs and this
glossary are English too.

## Glossary

The ubiquitous language of the project. Use these words in issue titles, tests,
schema and UI copy; don't drift to the synonyms listed as avoided.

- **Place** — a location where the club sketches. Carries a name, a point on the
  map, an address (street and number, postcode and city: it tells two Places of
  one name apart; seeded Places have none until someone edits them), a free-text
  description, five structured attributes (see below) and at
  most one Place image.
  _Avoid: Location, Spot, Venue._
- **Place image** — the one optional picture of a Place: a photo or a sketch,
  always with its author's name. Whoever adds it confirms they made it or the
  author agreed — see [ADR-0008](docs/adr/0008-one-image-per-place.md).
  _Avoid: Photo, Cover._
- **Place attribute** — one of the five structured facts about a Place that
  decide whether it suits a session: `indoor/outdoor` (`indoor` or `outdoor`),
  and `rain shelter`, `somewhere to sit`, `toilet or cafe nearby`,
  `transport stop` (yes or no). Each is independently nullable — see
  [ADR-0004](docs/adr/0004-nullable-place-attributes.md).
- **Outdoor season** — May to the end of September, as a rule. A club rule,
  not a fact about a Place: outside it the club meets indoors only. A Place's
  season is derived from `indoor/outdoor` and is not stored — see
  [ADR-0007](docs/adr/0007-season-derived-from-indoor-outdoor.md).
- **Past meetup** — a record that the club sketched at a Place on a given
  date. Has an optional `instagramUrl`. History, not a plan: most Past meetups
  come from the WhatsApp import and have no announcement. The same name is
  used in the UI, code, schema (`past_meetups`) and tests. Past meetups come
  from the WhatsApp import, from held Meetups (a Meetup becomes a Past meetup by
  itself once its date has passed), and from an Organizer adding one by hand.
  Participants do not add them; an Organizer may delete one, e.g. a cancelled
  meetup — see [ADR-0010](docs/adr/0010-past-meetups-come-from-the-import-and-held-meetups.md).
  **A Past meetup is always at an approved Place.** The club meets only at Places
  it has approved, so a meetup, past or planned, at a pending Place cannot exist.
  Every Past meetup is therefore public.
  _Avoid: Visit, Session, Event._
- **Participant** — a signed-in person. May add Places, edit them, add a Place
  image; every one of these is a submission that waits for an Organizer's
  approval.
- **Organizer** — a Participant who also runs meetups and approves or rejects
  submissions. Acts without approval. Only Organizers set Meetups and add or
  delete Past meetups. There can be several. Will later get
  tools of their own, and a way to merge Places that turn out to be one
  (a pending Place and an approved one, or two copies from before
  [ADR-0013](docs/adr/0013-refuse-duplicate-places.md)).
  _Avoid: Admin, Moderator._
- **Submission** — something a Participant added or changed that no Organizer
  has approved yet: a pending Place, a pending edit to an approved Place,
  or a pending image. Seen only by its author and Organizers —
  see [ADR-0009](docs/adr/0009-organizers-approve-participant-changes.md).
  There is no pending Past meetup ([ADR-0010](docs/adr/0010-past-meetups-come-from-the-import-and-held-meetups.md)).

Deferred terms, named here so they aren't reinvented under other names when
their time comes: **Meetup** (a planned future gathering, with an announcement
and an optional `externalUrl` for partner-hosted events) and **Sketch** (a
drawing, by an author, tied to a Place and optionally to a Meetup).

## Access rules

- **Reading requires no login.** A newcomer following a link out of WhatsApp
  must never meet a signup wall — losing newcomers is one of the pains the app
  exists to fix.
- **Login gates writes only**: adding or editing a Place (its image included),
  and, for Organizers, setting Meetups and adding or deleting Past meetups.
  Registration is open to anyone.
- Two roles: Participant and Organizer. Everything a Participant adds or
  changes is a submission that becomes public only when an Organizer approves
  it; what Organizers do applies at once — see
  [ADR-0009](docs/adr/0009-organizers-approve-participant-changes.md).
- **No second copy of a Place on the map.** Adding or editing a Place so that an
  approved Place with the same name (capital letters and extra spaces don't
  count) stands within 200 m is refused, with a link to the Place already there
  — see [ADR-0013](docs/adr/0013-refuse-duplicate-places.md). The same name far
  away, or another name at the same spot, is a different Place.

## Scope of the first version

In:

- the map, with Places on it
- the Place library: add, edit, view, and Organizers approving submissions
- one Place image per Place, with its author and the author's consent
  ([ADR-0008](docs/adr/0008-one-image-per-place.md))
- the Past meetup record (place + date), because the WhatsApp import produces exactly
  these pairs and they power "where haven't we been for a while"

Out, deliberately, for later:

- Meetups and announcements
- the Sketch gallery — many drawings per Place and per Meetup. It is the least
  connected to the organizers' pain. Storage, upload and the consent step arrive
  earlier with the Place image and get reused here. A Past meetup's `instagramUrl` keeps
  links to drawings from being lost in the meantime.
- organizer tools: picking a place by filter, assembling an announcement, a
  permanent page for newcomers. A filter over the five attributes is nearly free
  once the attributes exist in the schema, so it does not need designing now.

## Audience of the repository itself

This is a portfolio project as well as a real one, and part of what it shows is
how it was built with agents. The repository and its issues are public, and the
process is meant to be legible from the outside. That is why decisions live in
`docs/adr/` rather than only in someone's head.
