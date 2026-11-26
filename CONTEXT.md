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
  map, a free-text description and six structured attributes (see below).
  _Avoid: Location, Spot, Venue._
- **Place attribute** — one of the six structured facts about a Place that
  decide whether it suits a session: `indoor/outdoor`, `rain shelter`,
  `somewhere to sit`, `toilet or cafe nearby`, `transport stop`, `season`.
  Each is independently nullable — see
  [ADR-0004](docs/adr/0004-nullable-place-attributes.md).
- **Visit** — a record that the club sketched at a Place on a given date. Has an
  optional `instagramUrl`. A Visit is history, not a plan.
  _Avoid: Session, Event._
- **Participant** — a signed-in person. May add and edit Places, and add Visits.
- **Organizer** — a Participant who also runs meetups. Will later get tools of
  their own and the ability to merge duplicate Places.

Deferred terms, named here so they aren't reinvented under other names when
their time comes: **Meetup** (a planned future gathering, with an announcement
and an optional `externalUrl` for partner-hosted events) and **Sketch** (a
drawing, by an author, tied to a Place and optionally to a Meetup).

## Access rules

- **Reading requires no login.** A newcomer following a link out of WhatsApp
  must never meet a signup wall — losing newcomers is one of the pains the app
  exists to fix.
- **Login gates writes only**: adding or editing a Place, adding a Visit.
- Two roles: Participant and Organizer. No moderation queue — the club is small
  and trust is high. Duplicate Places are expected and get merged later by an
  Organizer rather than prevented up front.

## Scope of the first version

In:

- the map, with Places on it
- the Place library: add, edit, view
- the Visit record (place + date), because the WhatsApp import produces exactly
  these pairs and they power "where haven't we been for a while"

Out, deliberately, for later:

- Meetups and announcements
- the Sketch gallery — the heaviest part (storage, image handling, consent) and
  the least connected to the organizers' pain. `Visit.instagramUrl` keeps links
  to drawings from being lost in the meantime.
- organizer tools: picking a place by filter, assembling an announcement, a
  permanent page for newcomers. A filter over the six attributes is nearly free
  once the attributes exist in the schema, so it does not need designing now.

## Audience of the repository itself

This is a portfolio project as well as a real one, and part of what it shows is
how it was built with agents. The repository and its issues are public, and the
process is meant to be legible from the outside. That is why decisions live in
`docs/adr/` rather than only in someone's head.
