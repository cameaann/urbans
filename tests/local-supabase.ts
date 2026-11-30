import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Keys are read from the running local Supabase, never from the repository.
type LocalSupabaseKeys = { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string; MAILPIT_URL: string };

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

/** An address no one else in the test run uses; the local Supabase sends nothing out. */
export function testEmail(): string {
  return `test-${crypto.randomUUID()}@example.test`;
}

/**
 * Registers or logs in the way a person does: asks for a login link, finds the email
 * in the local Mailpit, and follows the link's token the way /auth/confirm does.
 * Returns a client signed in as that person.
 */
export async function logInWithEmailLink(email: string): Promise<SupabaseClient> {
  const { error } = await anonymousClient().auth.signInWithOtp({ email });
  if (error) throw error;
  const link = await loginLinkSentTo(email);
  return signInWithTokenHash(link.searchParams.get('token_hash') ?? '');
}

/** What /auth/confirm does with the token from a login link. */
async function signInWithTokenHash(tokenHash: string): Promise<SupabaseClient> {
  const client = anonymousClient();
  const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error) throw error;
  return client;
}

type MailpitSearch = { messages: { ID: string }[] };
type MailpitMessage = { HTML: string };

async function loginLinkSentTo(email: string): Promise<URL> {
  const { MAILPIT_URL } = localKeys();
  // The email arrives a moment after the request returns.
  for (let attempt = 0; attempt < 50; attempt++) {
    const search = (await (
      await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    ).json()) as MailpitSearch;
    if (search.messages.length) {
      const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${search.messages[0].ID}`)).json()) as MailpitMessage;
      const href = /href="([^"]*\/auth\/confirm[^"]*)"/.exec(message.HTML)?.[1];
      if (!href) throw new Error(`The email to ${email} has no /auth/confirm link:\n${message.HTML}`);
      return new URL(href.replaceAll('&amp;', '&'));
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No email reached ${email} in Mailpit.`);
}

const createdUsers: string[] = [];

/**
 * A signed-in Participant: a fresh account, made and signed in through the Auth admin
 * API so tests don't depend on email. Remove it with deleteTestUsers.
 */
export async function participantClient(): Promise<SupabaseClient> {
  return (await newSignedInAccount()).client;
}

/** A signed-in Organizer: a Participant marked as an Organizer by hand, as in README. */
export async function organizerClient(): Promise<SupabaseClient> {
  const { client, userId } = await newSignedInAccount();
  const { error } = await serviceRoleClient().from('organizers').insert({ user_id: userId });
  if (error) throw error;
  return client;
}

async function newSignedInAccount(): Promise<{ client: SupabaseClient; userId: string }> {
  const admin = serviceRoleClient().auth.admin;
  const email = testEmail();
  const { data: created, error } = await admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  createdUsers.push(created.user.id);
  const { data: link, error: linkError } = await admin.generateLink({ type: 'magiclink', email });
  if (linkError) throw linkError;
  return { client: await signInWithTokenHash(link.properties.hashed_token), userId: created.user.id };
}

/** Deletes the accounts this test file made, users added by email link included. */
export async function deleteTestUsers(...extra: string[]): Promise<void> {
  const admin = serviceRoleClient().auth.admin;
  for (const id of [...createdUsers.splice(0), ...extra]) {
    const { error } = await admin.deleteUser(id);
    if (error) throw error;
  }
}
