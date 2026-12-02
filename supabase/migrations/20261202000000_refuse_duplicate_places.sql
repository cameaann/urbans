-- No second copy of a Place on the map (ADR-0013). A duplicate is an approved Place with
-- the same name, ignoring capitals and extra spaces, closer than DUPLICATE_DISTANCE_M (200 m)
-- to another approved one. The same name far away (two kiosks with one sign) and another
-- name at the same spot (a café inside a museum) are different Places.
--
-- Checked here, not only in the app, so no way of writing gets round it (ADR-0002).
-- Pending Places are approved or rejected through submissions (#9) and are not compared.
-- Rows that were already duplicates before this migration stay; only new writes are checked.

create function public.refuse_duplicate_place()
returns trigger
language plpgsql
-- Reads every approved Place, whatever the writer may read.
security definer
set search_path = ''
as $$
declare
  duplicate_distance_m constant double precision := 200;
  key text := lower(regexp_replace(btrim(new.name), '\s+', ' ', 'g'));
  existing record;
begin
  if new.status <> 'approved' then
    return new;
  end if;
  -- An edit that keeps the name and the point (an attribute, say) makes no new copy.
  if tg_op = 'UPDATE' and new.name = old.name and new.latitude = old.latitude
     and new.longitude = old.longitude and old.status = new.status then
    return new;
  end if;
  -- The database's own upkeep (the seed command, the service key) is trusted.
  if (select auth.role()) = 'service_role' then
    return new;
  end if;

  -- Two people adding the same Place at the same moment: the second waits for the first.
  perform pg_advisory_xact_lock(hashtext('place:' || key));

  select p.id, p.name, distance.metres
    into existing
    from public.places p
    -- Metres on a small patch of the Earth: plenty at 200 m.
    cross join lateral (
      select sqrt(
        power((p.latitude - new.latitude) * 111320, 2)
        + power((p.longitude - new.longitude) * 111320 * cos(radians(new.latitude)), 2)
      ) as metres
    ) distance
   where p.id <> new.id
     and p.status = 'approved'
     and lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g')) = key
     and distance.metres < duplicate_distance_m
   order by distance.metres
   limit 1;

  if found then
    -- The app reads the Place already there from detail (its id) and hint (its name).
    raise exception 'This Place is already on the map.'
      using errcode = 'unique_violation', detail = existing.id::text, hint = existing.name;
  end if;
  return new;
end;
$$;

create trigger places_refuse_duplicates
  before insert or update of name, latitude, longitude, status on public.places
  for each row execute function public.refuse_duplicate_place();
