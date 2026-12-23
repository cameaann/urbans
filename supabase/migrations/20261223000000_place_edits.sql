-- A Participant's change to an approved Place is a submission (issue #10, ADR-0009): a pending
-- edit. Readers keep seeing the Place as it is; only the edit's author and Organizers see the
-- edit, until an Organizer approves it (its fields are written over the Place's) or rejects it
-- (it is deleted).

create table public.place_edits (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places (id) on delete cascade,
  -- Only the changed fields, by their column in places, e.g. {"seating": true, "description": null}.
  -- A field left out is not changed; null is a value of its own: "not known yet", or no description.
  changes jsonb not null check (jsonb_typeof(changes) = 'object' and changes <> '{}'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- One person's changes to one Place are one submission: the next change joins the one that waits.
  unique (place_id, created_by)
);

alter table public.place_edits enable row level security;

create policy "Authors and Organizers can read pending edits"
  on public.place_edits
  for select
  to authenticated
  using (created_by = (select auth.uid()) or (select public.is_organizer()));

-- Reading only: nobody writes the table directly, only the functions below do. Where Supabase's
-- default grants still apply they would allow writing, so they are taken back first. A reader
-- with no login may ask too, and row-level security gives them nothing.
revoke all on public.place_edits from anon, authenticated;
grant select on public.place_edits to anon, authenticated;
grant select, insert, update, delete on public.place_edits to service_role;

-- Saves a change to an approved Place as the signed-in person's pending edit. A second change
-- joins the first: a field given again takes the new value. A field given the value the Place
-- has now is no longer a change, so it leaves the edit, and an edit with nothing left is deleted.
-- Raises insufficient_privilege for someone not signed in, and when there is no approved Place
-- with this id (it does not say whether a pending one exists); check_violation when the change
-- could not be a Place.
create function public.suggest_place_edit(place_id uuid, changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- The fields people edit. A new one is added here and in approve_place_edit.
  editable constant text[] := array[
    'name', 'address', 'latitude', 'longitude', 'description',
    'indoor_outdoor', 'rain_shelter', 'seating', 'toilet_or_cafe', 'transport_stop'];
  author constant uuid := (select auth.uid());
  waiting public.place_edits;
  place public.places;
  changed public.places;
  merged jsonb;
  remaining jsonb;
begin
  if author is null then
    raise exception 'Log in to change a Place.' using errcode = 'insufficient_privilege';
  end if;
  if changes is null or jsonb_typeof(changes) <> 'object' or (changes - editable) <> '{}' then
    raise exception 'The change has a field people do not edit.' using errcode = 'check_violation';
  end if;

  -- Two changes by one person at the same moment: the second waits, then joins the first.
  perform pg_advisory_xact_lock(hashtext('place-edit:' || suggest_place_edit.place_id || author));
  select * into waiting from public.place_edits e
    where e.place_id = suggest_place_edit.place_id and e.created_by = author
    for update;
  select * into place from public.places p
    where p.id = suggest_place_edit.place_id and p.status = 'approved';
  if not found then
    raise exception 'No approved Place with this id.' using errcode = 'insufficient_privilege';
  end if;

  merged := coalesce(waiting.changes, '{}') || suggest_place_edit.changes;
  -- The Place as it would be. This also turns each value into its column's type, or raises.
  changed := jsonb_populate_record(place, merged);
  if (length(btrim(changed.name)) > 0) is not true
     or (merged ? 'address' and (length(btrim(changed.address)) > 0) is not true)
     or (changed.latitude between -90 and 90) is not true
     or (changed.longitude between -180 and 180) is not true then
    raise exception 'A Place needs a name, an address and a point on the map.' using errcode = 'check_violation';
  end if;

  select jsonb_object_agg(field, to_jsonb(changed) -> field) into remaining
    from unnest(editable) as field
    where to_jsonb(changed) -> field is distinct from to_jsonb(place) -> field
       -- A point is one thing: if it moved at all, both coordinates are kept.
       or (field in ('latitude', 'longitude')
           and (changed.latitude, changed.longitude) is distinct from (place.latitude, place.longitude));

  if remaining is null then
    delete from public.place_edits e where e.id = waiting.id;
  elsif waiting.id is not null then
    -- A new id, so an Organizer still looking at the edit as it was cannot approve what they
    -- have not seen: the old id no longer waits.
    update public.place_edits e set changes = remaining, id = gen_random_uuid() where e.id = waiting.id;
  else
    insert into public.place_edits (place_id, changes, created_by)
      values (suggest_place_edit.place_id, remaining, author);
  end if;
end;
$$;

-- Writes a pending edit's fields over the Place's current values, leaving its other fields as
-- they are, and deletes the edit. Of two edits to one field, the one approved last wins.
-- Raises insufficient_privilege for anyone but an Organizer, no_data_found when no such edit
-- waits, and unique_violation when the Place would become a second copy of another (ADR-0013);
-- the edit then still waits.
create function public.approve_place_edit(edit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  edit public.place_edits;
  place public.places;
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers approve submissions.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.place_edits where id = edit_id returning * into edit;
  if not found then
    raise exception 'No edit waits for approval with this id.' using errcode = 'no_data_found';
  end if;
  -- Locked, so a change someone saves at this moment to another field is not written back.
  select * into place from public.places where id = edit.place_id for update;
  place := jsonb_populate_record(place, edit.changes);
  update public.places set
      name = place.name,
      address = place.address,
      latitude = place.latitude,
      longitude = place.longitude,
      description = place.description,
      indoor_outdoor = place.indoor_outdoor,
      rain_shelter = place.rain_shelter,
      seating = place.seating,
      toilet_or_cafe = place.toilet_or_cafe,
      transport_stop = place.transport_stop
    where id = edit.place_id;
end;
$$;

-- Deletes a pending edit; the Place stays as it is. Raises as approve_place_edit.
create function public.reject_place_edit(edit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers reject submissions.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.place_edits where id = edit_id;
  if not found then
    raise exception 'No edit waits for approval with this id.' using errcode = 'no_data_found';
  end if;
end;
$$;

revoke execute on function public.suggest_place_edit(uuid, jsonb) from public, anon;
revoke execute on function public.approve_place_edit(uuid) from public, anon;
revoke execute on function public.reject_place_edit(uuid) from public, anon;
grant execute on function public.suggest_place_edit(uuid, jsonb) to authenticated;
grant execute on function public.approve_place_edit(uuid) to authenticated;
grant execute on function public.reject_place_edit(uuid) to authenticated;
