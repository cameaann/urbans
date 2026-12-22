-- The Place image (issue #11, ADR-0008): at most one picture of a Place, a photo or a sketch,
-- always with its author's name and the confirmation "I made this, or its author agreed to it
-- being shown here". For now only Organizers add, replace and remove it, and it shows at once;
-- a Participant's image as a submission comes with its own ticket.

alter table public.places
  -- Where the file is in the place-images bucket: "<place id>/<random id>.jpg".
  add column image_path text,
  -- The author's name, shown on the card ("by Anna").
  add column image_author text,
  -- When whoever added the image confirmed they made it or the author agreed.
  add column image_consent_at timestamptz,
  -- Who added it. Not readable through the API, as created_by: it would say who the Organizers are.
  add column image_added_by uuid references auth.users (id) on delete set null,
  -- An image is never shown without its author's name and the confirmation.
  add constraint places_image_has_author_and_consent
    check (image_path is null or (image_author is not null and length(trim(image_author)) > 0 and image_consent_at is not null));

-- Readers see the image and its author. Nobody writes these columns directly: only the
-- functions below do, so the confirmation and who added it cannot be left out.
grant select (image_path, image_author) on public.places to anon, authenticated;

-- One public bucket: anyone may open an image by its URL, as anyone may read an approved Place.
-- The app stores every image as a JPEG reduced to at most 1600 px on its longer side, which
-- is well under 3 MiB; the limits here only refuse anything that went around the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('place-images', 'place-images', true, 3145728, array['image/jpeg'])
-- A bucket of this name made by hand in the dashboard gets these settings instead of failing the migration.
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Only Organizers put files in the bucket and take them out. Removing a file needs reading it
-- too (Storage looks the file up first), so Organizers may read the bucket's rows; everyone
-- else opens the files by their public URL, which needs no policy.
create policy "Organizers can add Place images"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'place-images' and (select public.is_organizer()));

create policy "Organizers can see Place image files"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'place-images' and (select public.is_organizer()));

create policy "Organizers can delete Place images"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'place-images' and (select public.is_organizer()));

-- Sets or replaces the image of a Place, any Place, pending or approved. Returns the path of
-- the image it replaced (null if there was none), for the app to delete that file.
-- Raises insufficient_privilege for anyone but an Organizer, check_violation without the
-- confirmation or the author's name, and no_data_found when there is no such Place.
create function public.set_place_image(place_id uuid, new_path text, author text, author_consent boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous text;
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers add Place images.' using errcode = 'insufficient_privilege';
  end if;
  if author_consent is not true then
    raise exception 'An image needs the confirmation that its author agreed.' using errcode = 'check_violation';
  end if;
  -- The file must be one stored for this Place, not some other Place's.
  if new_path is null or new_path not like place_id::text || '/%' then
    raise exception 'The image file is not one of this Place.' using errcode = 'check_violation';
  end if;
  select image_path into previous from public.places where id = place_id for update;
  if not found then
    raise exception 'No Place with this id.' using errcode = 'no_data_found';
  end if;
  -- An empty author's name is refused by places_image_has_author_and_consent.
  update public.places
    set image_path = new_path,
        image_author = trim(author),
        image_consent_at = now(),
        image_added_by = (select auth.uid())
    where id = place_id;
  return previous;
end;
$$;

-- Removes the image of a Place, for example when its author asks. Returns the path of the
-- removed image (null if there was none), for the app to delete the file. Raises as above.
create function public.remove_place_image(place_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous text;
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers remove Place images.' using errcode = 'insufficient_privilege';
  end if;
  select image_path into previous from public.places where id = place_id for update;
  if not found then
    raise exception 'No Place with this id.' using errcode = 'no_data_found';
  end if;
  update public.places
    set image_path = null, image_author = null, image_consent_at = null, image_added_by = null
    where id = place_id;
  return previous;
end;
$$;

revoke execute on function public.set_place_image(uuid, text, text, boolean) from public, anon;
revoke execute on function public.remove_place_image(uuid) from public, anon;
grant execute on function public.set_place_image(uuid, text, text, boolean) to authenticated;
grant execute on function public.remove_place_image(uuid) to authenticated;
