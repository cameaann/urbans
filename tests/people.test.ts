import { afterAll, describe, expect, it } from 'vitest';
import { signedInPerson } from '@/lib/people';
import {
  anonymousClient,
  deleteTestUsers,
  logInWithEmailLink,
  organizerClient,
  participantClient,
  testEmail,
} from './local-supabase';

const registered: string[] = [];

afterAll(async () => {
  await deleteTestUsers(...registered);
});

describe('who is signed in', () => {
  it('is no one for a reader with no login', async () => {
    expect(await signedInPerson(anonymousClient())).toBeNull();
  });

  it('is a Participant for a new person who registered through the emailed link, with no one approving them', async () => {
    const email = testEmail();

    const client = await logInWithEmailLink(email);

    const person = await signedInPerson(client);
    if (person) registered.push(person.id);
    expect(person).toMatchObject({ email, role: 'participant' });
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
});
