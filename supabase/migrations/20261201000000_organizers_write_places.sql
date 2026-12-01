-- Organizers add and edit Places directly (issue #8). What they write is approved at once.
-- Participants' submissions arrive with issue #9; until then only Organizers write Places.

alter table public.places
  add column created_by uuid default auth.uid() references auth.users (id) on delete set null,
  add column updated_at timestamptz not null default now();

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger places_set_updated_at
  before update on public.places
  for each row execute function public.set_updated_at();

-- Supabase grants every column to anon and authenticated by default. Narrow that down:
-- a reader with no login writes nothing, and a signed-in person writes only the columns
-- people edit. created_by comes from the session, and timestamps from the database.
revoke insert, update, delete on public.places from anon, authenticated;
-- Who added a Place says who the Organizers are, which is not public (see the organizers
-- migration). A column cannot be taken out of a table-wide grant, so reading is granted
-- column by column, without created_by.
-- FROM HERE ON, A NEW COLUMN ON places IS NOT READABLE UNTIL A MIGRATION GRANTS IT:
--   grant select (the_column) on public.places to anon, authenticated;
-- and, if people write it, grant insert/update (the_column) to authenticated. README says so too.
revoke select on public.places from anon, authenticated;
grant select (id, name, latitude, longitude, status, description, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop, created_at, updated_at)
  on public.places to anon, authenticated;
grant insert (name, latitude, longitude, description, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop, status)
  on public.places to authenticated;
grant update (name, latitude, longitude, description, indoor_outdoor, rain_shelter, seating, toilet_or_cafe, transport_stop)
  on public.places to authenticated;

create policy "Organizers can add approved places"
  on public.places
  for insert
  to authenticated
  with check ((select public.is_organizer()) and status = 'approved');

-- Pending Places are edited and approved through submissions (issue #9), not here.
create policy "Organizers can edit approved places"
  on public.places
  for update
  to authenticated
  using ((select public.is_organizer()) and status = 'approved')
  with check ((select public.is_organizer()) and status = 'approved');
