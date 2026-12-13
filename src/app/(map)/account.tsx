'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { loginPath } from '@/lib/login';
import type { SignedInPerson } from '@/lib/people';
import { logOut } from './login/actions';

/** Who is signed in, over the map: a way to log in, or to log out. */
export function Account({ person }: { person: SignedInPerson | null }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  if (pathname === '/login' || pathname === '/auth/confirm') return null;

  if (!person) {
    return (
      <Link href={loginPath(query ? `${pathname}?${query}` : pathname)} className="account">
        Log in
      </Link>
    );
  }
  return (
    <form action={logOut} className="account">
      <span className="account-email">
        {person.email}
        {person.role === 'organizer' && ' · Organizer'}
      </span>
      <button type="submit">Log out</button>
    </form>
  );
}
