-- Past meetups: a record that the club sketched at a Place on a given date (issue #5).
-- History, not a plan. Rows come from the WhatsApp import (ADR-0006), from held
-- Meetups, and from Organizers adding one by hand. Participants do not add them,
-- so there is no pending Past meetup and no status (ADR-0010).
-- created_by is empty for imported rows.

create table public.past_meetups (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places (id) on delete cascade,
  date date not null,
  -- Shown as a link on the Place card, so only https links are accepted.
  instagram_url text check (instagram_url like 'https://%'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (place_id, date)
);

alter table public.past_meetups enable row level security;

-- Reading requires no login, and every Past meetup is public: a Past meetup is
-- always at an approved Place (CONTEXT.md), so there is none at a pending Place to hide.
-- Writes that add one refuse a pending Place (issue #13).
-- No one but the service role writes yet; Organizer writes arrive with their own ticket.
create policy "Anyone can read past meetups"
  on public.past_meetups
  for select
  to anon, authenticated
  using (true);
