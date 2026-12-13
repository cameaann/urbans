# ADR-0008: One image per Place in the first version

- **Status:** accepted
- **Date:** 2026-11-26

## Context

The Place card prototype (issue #1, branch `prototype/place-attributes-ui`)
settled on a large image at the top of the card, with the Place name under it.
`CONTEXT.md` had no image on a Place, and image storage was deferred together
with the Sketch gallery.

In WhatsApp, a meetup announcement often carries someone's sketch made at that
Place. For this club, the natural picture of a Place is a sketch, not only a
photo. A sketch is someone's work, so showing it needs the author's name and
the author's permission — the consent question that was one reason to defer
the gallery.

Two ways were considered: no images until the gallery exists, or one image per
Place now.

## Decision

A Place has **at most one image** in the first version. It may be a photo or a
sketch; the app does not distinguish them.

- The image is optional. A Place without one shows a shorter "add an image"
  slot on its card.
- An image always comes with an **author**: a free-text name, shown on the card
  ("by Anna").
- When adding an image, the Participant confirms **"I made this, or its author
  agreed to it being shown here."** Without the confirmation the upload does
  not go through.
- Any Participant may add the image or propose a replacement; like every
  Participant change, it is shown only after an Organizer approves it
  ([ADR-0009](0009-organizers-approve-participant-changes.md)). An Organizer
  removes an image if its author asks.
- Files go to **Supabase Storage** ([ADR-0002](0002-supabase-for-data-auth-and-storage.md)),
  reduced to a sensible size on upload.

## Consequences

- Cards and link previews in chats (ADR-0001) have a picture from the start.
- Storage, upload and the consent step arrive in the first version instead of
  with the gallery. That is more work now, and less later: the gallery reuses
  them.
- The WhatsApp import still brings no images: the chat is exported without
  media (ADR-0006), and the sketches there belong to their authors. Images are
  added by hand.
- Replacing an image deletes the previous one; there is no history of images.
- When the Sketch gallery arrives, the Place image may become "a chosen Sketch
  of this Place". This decision does not fix how; it only keeps the author and
  consent data the gallery will need anyway.

## Alternatives considered

- **No images until the gallery** — rejected: the card and link previews would
  stay without a picture for the whole first version.
- **Photo only, sketches later** — rejected: the club's own pictures of a Place
  are mostly sketches, and the consent step would have to be built twice.
