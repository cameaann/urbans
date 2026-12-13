# ADR-0001: Next.js over a Vite single-page app

- **Status:** accepted
- **Date:** 2026-11-26

## Context

The app's distribution channel is a link. Organizers announce meetups by pasting
links into WhatsApp, Facebook and Instagram, and a newcomer's first contact with
the app is that link in a chat.

An existing project in the same workspace uses React 18 + TypeScript + Vite +
Sass, so reusing that stack was the obvious default and would have cost nothing
to learn.

A Vite single-page app serves an essentially empty HTML document and fills it in
on the client. A link to such an app shows up in a chat as a bare URL — no
title, no image, no description — because the preview crawler never runs the
JavaScript. For an app whose spread depends on links in chats, that is a direct
loss of the main scenario, not a cosmetic detail.

## Decision

Use **Next.js (App Router) with TypeScript**. Server rendering produces real
HTML, which gives Open Graph previews in chats and indexable pages in search.

## Consequences

- A link to a Place or a Past meetup shows its name and image inside WhatsApp, Facebook
  and Instagram, before anyone clicks.
- React and TypeScript carry over from existing experience; what is new is
  routing and server components.
- The app needs a hosting target that runs server code. See
  [ADR-0002](0002-supabase-for-data-auth-and-storage.md) for the data side and
  Vercel for deployment.
- Slightly more moving parts than a static build, and a bundler we don't control
  as directly as Vite.

## Alternatives considered

- **Vite SPA** — rejected: no link previews, which is the point.
- **Vite SPA plus prerendering of a few routes** — rejected: Places and Past meetups
  are dynamic, so the pages that need previews are exactly the ones prerendering
  can't cover.
