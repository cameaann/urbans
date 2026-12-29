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

> Status: first version in progress — approved Places on a map, each with its
> own page; login; Participants submit new Places and changes to approved ones,
> and Organizers approve or reject them. See [`CONTEXT.md`](CONTEXT.md) for the domain and
> [`docs/adr/`](docs/adr/) for the decisions and what was rejected.

## Running locally

Needs Node.js and Docker (for the local Supabase).

```sh
npm install
npm run db:start        # local Supabase on ports 55420–55429; applies migrations and supabase/seed.sql
cp .env.example .env.local
npx supabase status     # copy "API URL" and the anon key into .env.local
npm run dev             # http://localhost:3000
```

For the map search, also put a Digitransit key into `.env.local` as `DIGITRANSIT_API_KEY`:
register at https://portal-api.digitransit.fi, subscribe to the geocoding product and take
the key from *Profile*. Everything else works without it.

- `npm test` runs the tests against the running local Supabase.
- `npm run typecheck` checks types.
- `npm run db:reset` re-applies migrations and the development seed.
- `npm run db:stop` stops the local Supabase.
- `npm run db:seed-places -- <seed-list.json>` loads a reviewed list of Places and
  Past meetup dates ([ADR-0006](docs/adr/0006-cold-start-from-whatsapp-export.md)).
  It needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the environment
  (`npx supabase status` prints both for the local Supabase) and is safe to run
  again: a Place the seed added before is found by the list entry it came from,
  even if an Organizer has since renamed or moved it; otherwise an approved Place
  is matched by name (capital letters and extra spaces don't count). A matched
  Place is left as it is, and a Past meetup is matched by Place and date. Seeded Places are approved, with every attribute "not known
  yet". The file holds only names, points and dates, as in
  [`tests/fixtures/sample-seed-list.json`](tests/fixtures/sample-seed-list.json);
  anything else in it is refused, and so is a date after today. Needs Node.js 23.6
  or later. If the command stops with an error partway because the connection
  dropped, run it again: it loads what is missing and adds no duplicates. If the
  same error comes back, check the two variables.

The local Supabase uses ports 55420–55429 rather than the CLI's defaults, so it
can run next to another local Supabase project.

### Logging in locally

Login is by an emailed link ([ADR-0011](docs/adr/0011-login-by-emailed-link.md)).
The local Supabase sends no real email: open Mailpit at http://127.0.0.1:55424
to read the login link. Any address works, and a new one is registered at once.

### Making someone an Organizer

There is no UI for roles. An Organizer is a person with a row in
`public.organizers`. After the person has logged in once, run this in the SQL
editor of Supabase Studio (http://127.0.0.1:55423 locally):

```sql
insert into public.organizers (user_id)
select id from auth.users where email = 'their@email.address';
```

To take the role away, delete that row. The change shows on the next page load.

### Adding a column to `places`

Readers may read `places` only column by column, so that `created_by` (which would
say who the Organizers are) stays hidden. A new column is therefore unreadable,
and every Place page fails, until its migration grants it:

```sql
grant select (the_column) on public.places to anon, authenticated;
-- and, if people edit it:
grant insert (the_column), update (the_column) on public.places to authenticated;
```

A column people edit must also be let into pending edits: the `editable` list in
`suggest_place_edit` and the update in `approve_place_edit`, both in
`supabase/migrations/20261223000000_place_edits.sql` (replace them in the new migration).

### Adding a table

Neither the cloud project nor the local Supabase grants a new table to the Data API
roles by itself (`auto_expose_new_tables` is off in `supabase/config.jsonc`, as in the
cloud). Its migration grants what each role uses, next to its row-level security
policies, for example:

```sql
grant select on public.the_table to anon, authenticated;
grant select, insert, update, delete on public.the_table to service_role;
```

## Deployment

Pull requests get a Vercel preview, and every merge to `main` applies new migrations to
the cloud database and deploys to production, through GitHub Actions. How it works, and
the one-time setup of secrets: [`docs/deployment.md`](docs/deployment.md).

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
| Map search | Digitransit geocoding (free, needs a key) — [ADR-0014](docs/adr/0014-map-search-with-digitransit.md) |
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
