import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Keys are read from the running local Supabase, never from the repository.
type LocalSupabaseKeys = { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };

let keys: LocalSupabaseKeys | undefined;

function localKeys(): LocalSupabaseKeys {
  if (!keys) {
    let out: string;
    try {
      out = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (cause) {
      throw new Error('The local Supabase is not running. Start Docker, then run `npm run db:start`.', { cause });
    }
    keys =JSON.parse(out.slice(out.indexOf('{'))) as LocalSupabaseKeys;
  }
  return keys;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** A reader with no login. */
export function anonymousClient(): SupabaseClient {
  const { API_URL, ANON_KEY } = localKeys();
  return createClient(API_URL, ANON_KEY, noSession);
}

/** Bypasses row-level security. Only for arranging test data. */
export function serviceRoleClient(): SupabaseClient {
  const { API_URL, SERVICE_ROLE_KEY } = localKeys();
  return createClient(API_URL, SERVICE_ROLE_KEY, noSession);
}
