# ADR-0005: No API integrations with the club's channels

- **Status:** accepted
- **Date:** 2026-11-26

## Context

The club announces meetups in WhatsApp, Facebook and Instagram, and discussion
stays in WhatsApp by design. The app has to feed those channels rather than
compete with them.

"Links flow from the app into the chat" can mean a button that copies prepared
text, or a genuine integration — a WhatsApp Business API bot posting into the
group, Facebook page publishing, Instagram scheduling. The gap between those is
roughly half an hour of work against several weeks, plus app review processes and
credentials belonging to accounts the author may not administer.

The gallery raises the mirror-image question: should it import the club's
Instagram posts?

## Decision

**No integrations.** The app provides a button that copies a prepared English
announcement, including the link, for a human to paste wherever it belongs.

The gallery, when it exists, does **not** import from Instagram. A Past meetup (and
later a Sketch) carries an optional `instagramUrl` instead.

## Consequences

- The outbound path is a few lines of clipboard code that cannot break when a
  platform changes its API terms.
- A human stays in the loop on every announcement, which matches how the club
  already works.
- Nothing is posted automatically, so an organizer still does the pasting.
- Importing from Instagram would not have helped anyway: a post there is not tied
  to a Place, which is the whole value the app adds.
