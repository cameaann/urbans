-- Past meetups: a record that the club sketched at a Place on a given date (issue #5).
-- History, not a plan: most rows come from the WhatsApp import (ADR-0006), so
-- created_by is empty for them and the Instagram link is optional.
-- A Participant's Past meetup waits for an Organizer's approval (ADR-0009).

create type public.past_meetup_status as enum ('pending', 'approved');

create table public.past_meetups (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places (id) on delete cascade,
  date date not null,
  -- Shown as a link on the Place card, so only https links are accepted.
  instagram_url text check (instagram_url like 'https://%'),
  status public.past_meetup_status not null default 'pending',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (place_id, date)
);

alter table public.past_meetups enable row level security;

-- Reading requires no login: anyone may read approved Past meetups.
create policy "Anyone can read approved past meetups"
  on public.past_meetups
  for select
  to anon, authenticated
  using (status = 'approved');
