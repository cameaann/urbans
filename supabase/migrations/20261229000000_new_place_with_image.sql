-- A new Place and its image are one submission (issue #12, ADR-0009): approving the Place
-- publishes the image with it, in one step.

-- Approves a pending Place, with the image that waits for it if there is one. SQL cannot move
-- files, so the app first copies the image's file to the public place-images bucket and gives
-- its path there. Returns the path of the image it replaced (null if there was none), for the
-- app to delete that file.
-- Raises insufficient_privilege for anyone but an Organizer, and no_data_found when no such
-- Place waits, or when the image waiting for it is not the one named: added or changed since
-- the Organizer looked, so nobody approves an image they have not seen.
drop function public.approve_place(uuid);

create function public.approve_place(place_id uuid, image_id uuid default null, public_path text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  submission public.place_image_submissions;
  previous text;
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers approve submissions.' using errcode = 'insufficient_privilege';
  end if;
  -- Locks the Place, so an image suggested at the same moment comes before or after, not in between.
  select p.image_path into previous from public.places p
    where p.id = approve_place.place_id and p.status = 'pending' for update;
  if not found then
    raise exception 'No Place waits for approval with this id.' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.place_image_submissions s
             where s.place_id = approve_place.place_id and s.id is distinct from approve_place.image_id) then
    raise exception 'The image waiting for this Place has changed.' using errcode = 'no_data_found';
  end if;
  -- The check against a second copy of a Place (ADR-0013) runs here too: a pending Place
  -- whose twin was approved meanwhile is refused.
  update public.places p set status = 'approved' where p.id = approve_place.place_id;
  if approve_place.image_id is null then
    return null;
  end if;

  delete from public.place_image_submissions s
    where s.id = approve_place.image_id and s.place_id = approve_place.place_id
    returning * into submission;
  if not found then
    raise exception 'No image waits for this Place with this id.' using errcode = 'no_data_found';
  end if;
  if approve_place.public_path is null or approve_place.public_path not like approve_place.place_id::text || '/%' then
    raise exception 'The image file is not one of this Place.' using errcode = 'check_violation';
  end if;
  update public.places p
    set image_path = approve_place.public_path,
        image_author = submission.image_author,
        image_consent_at = submission.image_consent_at,
        image_added_by = submission.created_by
    where p.id = approve_place.place_id;
  return previous;
end;
$$;

revoke execute on function public.approve_place(uuid, uuid, text) from public, anon;
grant execute on function public.approve_place(uuid, uuid, text) to authenticated;
