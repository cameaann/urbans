-- A rejected Place is deleted with its image (ADR-0009). An Organizer may have added an image
-- to a pending Place (issue #11); reject_place now returns that image's path, so the app
-- deletes its file from the public bucket too. Storage files cannot be deleted from SQL.
-- The return type changes, so the function is dropped and made again, with its grants.

drop function public.reject_place(uuid);

create function public.reject_place(place_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  image text;
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers reject submissions.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.places where id = place_id and status = 'pending'
    returning image_path into image;
  if not found then
    raise exception 'No Place waits for approval with this id.' using errcode = 'no_data_found';
  end if;
  return image;
end;
$$;

revoke execute on function public.reject_place(uuid) from public, anon;
grant execute on function public.reject_place(uuid) to authenticated;
