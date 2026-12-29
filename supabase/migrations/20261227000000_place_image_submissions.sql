-- A Participant's Place image is a submission (issue #12, ADR-0009): a pending image. The
-- Place keeps the image it has, or none, until an Organizer approves the new one. Only its
-- author and Organizers see a pending image, the file included.

create table public.place_image_submissions (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places (id) on delete cascade,
  -- Where the file is in the pending-place-images bucket: "<uploader id>/<place id>/<random id>.jpg".
  image_path text not null unique,
  -- As on places (ADR-0008): never an image without its author's name and the confirmation.
  image_author text not null check (length(trim(image_author)) > 0),
  image_consent_at timestamptz not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- One person has one image waiting for a Place: the next one takes its place.
  unique (place_id, created_by)
);

alter table public.place_image_submissions enable row level security;

create policy "Authors and Organizers can read pending images"
  on public.place_image_submissions
  for select
  to authenticated
  using (created_by = (select auth.uid()) or (select public.is_organizer()));

-- Reading only, as place_edits: the functions below are the only way to write.
revoke all on public.place_image_submissions from anon, authenticated;
grant select on public.place_image_submissions to anon, authenticated;
grant select, insert, update, delete on public.place_image_submissions to service_role;

-- Pending files have a bucket of their own, a private one: in the public place-images bucket
-- anyone could open them by URL. The limits are the same as there.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pending-place-images', 'pending-place-images', false, 3145728, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Uploaders and Organizers can see pending image files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'pending-place-images'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_organizer()))
  );

-- While a submission waits, its uploader can neither delete its file nor put another in its
-- place, so what an Organizer approves is what they looked at. There is no update policy,
-- so a file is never written over. (The submission's row is the uploader's own, so
-- row-level security lets these checks see it.)
create policy "Signed-in people can add pending image files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'pending-place-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.place_image_submissions s where s.image_path = objects.name)
  );

create policy "Uploaders and Organizers can delete pending image files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'pending-place-images'
    and (
      (select public.is_organizer())
      or ((storage.foldername(name))[1] = (select auth.uid())::text
          and not exists (select 1 from public.place_image_submissions s where s.image_path = objects.name))
    )
  );

-- Saves an uploaded file as the signed-in person's pending image of a Place: an approved one,
-- or their own that still waits. Returns the path of the image of theirs it replaced (null if
-- none), for the app to delete that file.
-- Raises insufficient_privilege for someone not signed in and for no such Place (it does not
-- say whether someone else's pending one exists), and check_violation without the
-- confirmation, the author's name, or a file this person uploaded for this Place.
create function public.suggest_place_image(place_id uuid, new_path text, author text, author_consent boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  person constant uuid := (select auth.uid());
  previous text;
begin
  if person is null then
    raise exception 'Log in to add a Place image.' using errcode = 'insufficient_privilege';
  end if;
  if author_consent is not true then
    raise exception 'An image needs the confirmation that its author agreed.' using errcode = 'check_violation';
  end if;
  if (length(trim(author)) > 0) is not true then
    raise exception 'An image needs the name of its author.' using errcode = 'check_violation';
  end if;
  perform 1 from public.places p
    where p.id = suggest_place_image.place_id and (p.status = 'approved' or p.created_by = person);
  if not found then
    raise exception 'No Place with this id to add an image to.' using errcode = 'insufficient_privilege';
  end if;
  if new_path is null
     or new_path not like person::text || '/' || suggest_place_image.place_id::text || '/%'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'pending-place-images' and o.name = new_path) then
    raise exception 'The image file is not one uploaded for this Place.' using errcode = 'check_violation';
  end if;

  -- Two images by one person at the same moment: the second waits, then replaces the first.
  perform pg_advisory_xact_lock(hashtext('place-image:' || suggest_place_image.place_id || person));
  -- Deleted and added anew, so it has a new id: an Organizer still looking at the image as it
  -- was cannot approve one they have not seen.
  delete from public.place_image_submissions s
    where s.place_id = suggest_place_image.place_id and s.created_by = person
    returning s.image_path into previous;
  insert into public.place_image_submissions (place_id, image_path, image_author, image_consent_at, created_by)
    values (suggest_place_image.place_id, new_path, trim(author), now(), person);
  return previous;
end;
$$;

-- Makes a pending image the image of its Place. SQL cannot move files, so the app first copies
-- the file to the public place-images bucket and gives its path there. Returns the path of the
-- image it replaced (null if there was none), for the app to delete that file.
-- Raises insufficient_privilege for anyone but an Organizer, and no_data_found when no such
-- image waits.
create function public.approve_place_image(submission_id uuid, public_path text)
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
  delete from public.place_image_submissions where id = submission_id returning * into submission;
  if not found then
    raise exception 'No image waits for approval with this id.' using errcode = 'no_data_found';
  end if;
  if public_path is null or public_path not like submission.place_id::text || '/%' then
    raise exception 'The image file is not one of this Place.' using errcode = 'check_violation';
  end if;
  select image_path into previous from public.places where id = submission.place_id for update;
  update public.places
    set image_path = public_path,
        image_author = submission.image_author,
        image_consent_at = submission.image_consent_at,
        image_added_by = submission.created_by
    where id = submission.place_id;
  return previous;
end;
$$;

-- Deletes a pending image; the Place stays as it is. Returns the path of its file, for the app
-- to delete. Raises as approve_place_image.
create function public.reject_place_image(submission_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  rejected text;
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers reject submissions.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.place_image_submissions where id = submission_id returning image_path into rejected;
  if not found then
    raise exception 'No image waits for approval with this id.' using errcode = 'no_data_found';
  end if;
  return rejected;
end;
$$;

revoke execute on function public.suggest_place_image(uuid, text, text, boolean) from public, anon;
revoke execute on function public.approve_place_image(uuid, text) from public, anon;
revoke execute on function public.reject_place_image(uuid) from public, anon;
grant execute on function public.suggest_place_image(uuid, text, text, boolean) to authenticated;
grant execute on function public.approve_place_image(uuid, text) to authenticated;
grant execute on function public.reject_place_image(uuid) to authenticated;
