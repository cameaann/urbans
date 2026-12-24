# Deployment

`.github/workflows/deploy.yml` does all of it:

| When | What runs |
|---|---|
| A pull request to `main` is opened or updated | Typecheck and tests; a Vercel **preview** deployment, linked in a comment on the PR; a dry run listing the migrations that merging would apply to the cloud database |
| A commit lands on `main` (a merge) | Typecheck and tests; then build, **apply migrations** to the cloud database, and deploy to **production**, in that order |
| *Run workflow* by hand on the Actions tab | The production steps, for the chosen branch |

Production waits for the tests, so a merge with failing tests is not deployed. The build
comes before the migrations, so a build that fails leaves the database as it was; the
migrations come before the deployment, so new code never runs against a database that
lacks its columns.

Vercel's own Git deployments are switched off in `vercel.json`, so every change is
deployed once, by the workflow.

## Previews and the database

There is one cloud database. A preview reads it with the same settings as production,
and the migrations of an unmerged PR are **not** applied to it. A preview of a PR that
needs a new column will therefore fail on the pages that read it until the PR is
merged. The dry run on the PR shows which migrations those are.

## The seed list

The seed (`npm run db:seed-places`) is not part of the workflow: the seed list comes
from the club's WhatsApp export and is not in this repository (ADR-0006). Run it by
hand against the cloud database **after** the deployment that brings its migrations,
with the cloud `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. It is safe to run again.

## One-time setup

### 1. Vercel project

1. Install the CLI and log in: `npm i -g vercel`, then `vercel login`.
2. In the repository folder run `vercel link` and pick (or create) the project.
   This writes `.vercel/project.json` (ignored by Git) with `orgId` and `projectId`.
3. In the Vercel dashboard, *Project → Settings → Environment Variables*, set
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to the cloud
   Supabase values (*Supabase → Project Settings → API*), for both **Production** and
   **Preview**. Set `DIGITRANSIT_API_KEY` there too, for both: the key of the map search
   ([ADR-0014](adr/0014-map-search-with-digitransit.md)).
4. *Account Settings → Tokens*: create a token for GitHub Actions.

### 2. Cloud database connection

*Supabase → Connect → Connection string*, the **Session pooler** one (port 5432).
GitHub's runners have no IPv6, and the direct connection needs it. Put the database
password into it in place of `[YOUR-PASSWORD]`.

### 3. GitHub secrets

*GitHub → repository Settings → Secrets and variables → Actions → New repository secret*:

| Secret | Value |
|---|---|
| `VERCEL_TOKEN` | the token from step 1.4 |
| `VERCEL_ORG_ID` | `orgId` from `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | `projectId` from `.vercel/project.json` |
| `SUPABASE_DB_URL` | the session pooler connection string from step 2 |

*Settings → Environments* gets a `production` environment on the first run. Adding
yourself as a required reviewer there makes each production deployment wait for a click.

### 4. Check the cloud database's migration history

`supabase db push` applies the migrations that are missing from the database's history
table (`supabase_migrations.schema_migrations`). If earlier migrations were applied by
hand in the SQL editor, the history doesn't know them and the first push would try to
run them again and fail. Check before the first merge:

```sh
npx supabase migration list --remote="<session pooler connection string>"
```

Every migration that is already in the cloud database must show in the *Remote*
column. For any that is there but not listed, mark it applied without running it:

```sh
npx supabase migration repair --status applied 20261127000000 --remote="<...>"
```

Leave out the migrations that are really missing (such as `20261213000000_place_seed_key`):
the first production deployment applies them.
