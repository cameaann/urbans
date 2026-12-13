import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Refreshes a signed-in person's session. The access token lasts an hour; on each
 * request past that, the long-lived refresh token in the cookies gets a new one, and
 * the new cookies go back to the browser. Server components cannot write cookies, so
 * this has to happen here. It decides nothing about access: row-level security does.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        // Responses that carry a session must not be cached and served to someone else.
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    },
  });
  // Refreshes the session if it has expired. Nothing may run between creating the
  // client and this call, or the person may be signed out at random.
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  // Every page, but not Next's own files or images.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
