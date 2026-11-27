# ADR-0002: Supabase for data, auth and storage

- **Status:** accepted
- **Date:** 2026-11-26

## Context

The app needs persistent data (Places, Past meetups), authentication for writes, and —
once the Sketch gallery arrives — file storage for images. The access rules are
simple but real: anyone may read, signed-in Participants may write, Organizers
may do slightly more.

This is also a portfolio project, so what the stack demonstrates matters
alongside what it does.

## Decision

Use **Supabase**: Postgres for data, Supabase Auth for login, Supabase Storage
for images later. Express the access rules as **row-level security policies** on
the tables.

## Consequences

- Real Postgres and a real SQL schema, which is worth more in a portfolio than a
  proprietary document store.
- The access rules from `CONTEXT.md` live in one declarative place next to the
  data, instead of being spread across route handlers where they can drift.
- Auth and Storage are already there when the gallery is built, so that step
  won't need a new provider.
- A hosted dependency with a free tier that has limits; if the club ever outgrows
  it, Postgres is portable in a way a proprietary store would not be.
- Keys must never be committed — the repository is public. They live in Vercel
  environment variables, with a valueless `.env.example` in the repo.

## Alternatives considered

- **Firebase** — rejected: NoSQL data model, and the security rules language is
  proprietary. Weaker as a portfolio artefact.
- **Own Node server plus a managed Postgres** — rejected for now: more code to
  write and operate for no gain at this size, and auth would have to be built.
