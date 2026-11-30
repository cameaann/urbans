# ADR-0011: Login by an emailed link

- **Status:** accepted
- **Date:** 2026-11-30

## Context

Login gates writes only, and registration is open
([ADR-0009](0009-organizers-approve-participant-changes.md)). The people who
log in are club members who come from a WhatsApp link, often on a phone, and
want to add one fact about a Place. Every extra step at login loses some of
them, so the login has to be quick the first time and rare after that.

## Decision

- **Log in with a link sent by email** (Supabase Auth, email OTP). There is
  one form: a new address gets an account at once, a known one logs in. No
  password.
- The email links to the app's own `/auth/confirm` page, which signs the person
  in **on the server** and sets the session in cookies. The link carries a
  token hash, not a PKCE code, so it works whichever browser opens it.
- `/auth/confirm` signs in only when the person presses a button, not when the
  page is opened: mail scanners open links to check them, and that would use
  up the one-time token before the person clicks.
- The session lives in cookies that last 400 days (the `@supabase/ssr` default)
  and are refreshed on each request by `src/proxy.ts`, so a person stays
  logged in between visits and after closing the browser.
- After logging in, the person goes back to the page where they started.
- The email templates are in `supabase/templates/` for the local Supabase. The
  hosted project needs the same templates ("Confirm signup" and "Magic Link")
  set in its dashboard, and its Site URL set to the app's address.

## Consequences

- No passwords to store, reset or forget, and nothing to build for "forgot my
  password".
- Logging in on a new device needs access to one's email there. People who
  read email on their phone and use the app on a computer open the link on
  the phone, and log in there; they then ask for a link again on the computer.
- Sending email in production needs a real SMTP provider: Supabase's built-in
  sender is limited to a few emails an hour.

## Alternatives considered

- **Email and password** — rejected: one more thing to remember for an action
  people take a few times a year, plus a reset flow to build.
- **A six-digit code typed into the page** — kept in mind: it works across
  devices without a link, but typing it on a phone while switching apps is
  fiddly. Supabase sends both from the same request, so it can be added later.
- **Google or other social login** — rejected for now: needs an app registered
  with each provider, and not every member has or wants to use such an account.
