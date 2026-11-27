# urbans

A web app for the **Helsinki Urban Sketchers** club: a map of places to sketch,
with the club's history of where it has drawn and when.

The club already talks in WhatsApp and posts to Instagram, and this app does not
replace either. It covers what those channels lose — announcements that sink in
the chat, past locations that can't be found again, and drawings tied to neither
a place nor a meetup.

The map of places is the core. The people it is built for first are the
**organizers**: there are few of them, and every meetup means picking a place,
writing an announcement, and not losing newcomers.

> Status: design settled, no application code yet. See
> [`CONTEXT.md`](CONTEXT.md) for the domain and
> [`docs/adr/`](docs/adr/) for the decisions and what was rejected.

## First version

In scope: the map, the Place library (add, edit, view), and a Past meetup record of
place plus date.

Deliberately deferred: meetups and announcements, the sketch gallery, and
organizer tools (filtering places, assembling an announcement, a page for
newcomers). A Place carries five structured attributes from the start, so the
filter is nearly free to add later.

## Stack

| | |
|---|---|
| Framework | Next.js (App Router) + TypeScript — [ADR-0001](docs/adr/0001-nextjs-over-vite-spa.md) |
| Data, auth, storage | Supabase (Postgres, row-level security) — [ADR-0002](docs/adr/0002-supabase-for-data-auth-and-storage.md) |
| Map | Leaflet + OpenStreetMap tiles — [ADR-0003](docs/adr/0003-leaflet-with-openstreetmap-tiles.md) |
| Hosting | Vercel |

Reading the app needs no login; login gates writes only.

## How this is built

This repository is public on purpose. Alongside the app, it is a record of
building software with coding agents — so the decisions live in `docs/adr/` with
their rejected alternatives, the domain language lives in `CONTEXT.md`, and the
work is tracked in public issues rather than in someone's head.

Conventions for agents working in this repo are in
[`CLAUDE.md`](CLAUDE.md) and [`docs/agents/`](docs/agents/).

Everything in this repository is written in English, including issues and commit
messages. The club is an international community and writes its announcements in
English, so the app carries no internationalisation layer either.
