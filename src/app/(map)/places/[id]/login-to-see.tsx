'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { loginPath } from '@/lib/login';

/**
 * For someone signed out on a missing Place: a pending Place is seen only by its author and
 * Organizers (ADR-0009), so it may be theirs. Logging in brings them back to this page.
 * The page's own address comes from the browser, since a not-found page gets no params.
 */
export function LoginToSee() {
  const pathname = usePathname();
  return (
    <p>
      Added this Place yourself, or an Organizer? <Link href={loginPath(pathname)}>Log in to see it</Link>.
    </p>
  );
}
