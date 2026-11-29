// Loads a reviewed seed list of Places and Past meetup dates (ADR-0006) into Supabase.
// Safe to run again: see seedPlaces in the Place library.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run db:seed-places -- <seed-list.json>
//
// Runs on Node's built-in type stripping, so it imports with .ts extensions and no "@/" alias.

import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { parseSeedList, seedPlaces } from '../src/lib/place-library.ts';

const file = process.argv[2];
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!file) {
  console.error('Usage: npm run db:seed-places -- <seed-list.json>');
  process.exit(1);
}
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; for the local Supabase, `npx supabase status` prints both.');
  process.exit(1);
}

const list = parseSeedList(JSON.parse(readFileSync(file, 'utf8')));
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { placesAdded, pastMeetupsAdded } = await seedPlaces(client, list);

console.log(
  `${list.places.length} Places in ${file}: added ${placesAdded} Places and ${pastMeetupsAdded} Past meetups; the rest were already there.`,
);
