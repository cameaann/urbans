import { afterAll, describe, expect, it } from 'vitest';
import { signedInPerson } from '@/lib/people';
import {
  anonymousClient,
  deleteTestUsers,
  logInWithEmailLink,
  organizerClient,
  participantClient,
  serviceRoleClient,
  testEmail,
} from './local-supabase';

afterAll(() => deleteTestUsers());

describe('who is signed in', () => {
  it('is no one for a reader with no login', async () => {
    expect(await signedInPerson(anonymousClient())).toBeNull();
  });

  it('is a Participant for a new person who registered through the emailed link, with no one approving them', async () => {
    const email = testEmail();

    const client = await logInWithEmailLink(email);

    expect(await signedInPerson(client)).toMatchObject({ email, role: 'participant' });
  });

  it('is an Organizer for a person marked as one in the database', async () => {
    const person = await signedInPerson(await organizerClient());

    expect(person?.role).toBe('organizer');
  });

  it('stays a Participant when a Participant tries to mark themselves as an Organizer', async () => {
    const client = await participantClient();
    const me = await signedInPerson(client);

    const { error } = await client.from('organizers').insert({ user_id: me!.id });

    expect(error).not.toBeNull();
    expect((await signedInPerson(client))?.role).toBe('participant');
  });

  it('is no one once the session was ended elsewhere', async () => {
    const client = await participantClient();
    const { data } = await client.auth.getSession();

    const { error } = await serviceRoleClient().auth.admin.signOut(data.session!.access_token, 'global');
    if (error) throw error;

    expect(await signedInPerson(client)).toBeNull();
  });

  it('fails, rather than saying no one is signed in, when the Auth server turns requests away for a while', async () => {
    let tooManyRequests = false;
    const client = await participantClient((input, init) =>
      tooManyRequests
        ? Promise.resolve(
            new Response(JSON.stringify({ code: 429, error_code: 'over_request_rate_limit', msg: 'Too many requests' }), {
              status: 429,
              headers: { 'content-type': 'application/json' },
            }),
          )
        : fetch(input, init),
    );

    tooManyRequests = true;

    await expect(signedInPerson(client)).rejects.toThrow();
  });

  it('fails, rather than saying no one is signed in, when the Auth server cannot be reached', async () => {
    let authServerDown = false;
    const client = await participantClient((input, init) =>
      authServerDown ? Promise.reject(new TypeError('fetch failed')) : fetch(input, init),
    );

    authServerDown = true;

    await expect(signedInPerson(client)).rejects.toThrow();
  });
});
