-- Places: the core of the app. Only what the walking skeleton needs (issue #3);
-- attributes, description and the Place image arrive with later tickets.

create type public.place_status as enum ('pending', 'approved');

create table public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  status public.place_status not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.places enable row level security;

-- Reading requires no login: anyone may read approved Places.
create policy "Anyone can read approved places"
  on public.places
  for select
  to anon, authenticated
  using (status = 'approved');
