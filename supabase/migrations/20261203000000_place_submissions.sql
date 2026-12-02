-- A Participant's new Place is a submission (issue #9, ADR-0009): a pending Place that
-- only its author and Organizers see, which the author may change while it waits, and
-- which an Organizer approves (it becomes public) or rejects (it is deleted).

-- Its author and Organizers see a pending Place. created_by is not granted to anyone,
-- but a policy reads it whatever the grants say.
create policy "Authors and Organizers can read pending places"
  on public.places
  for select
  to authenticated
  using (status = 'pending' and (created_by = (select auth.uid()) or (select public.is_organizer())));

-- Anyone signed in may add a pending Place. created_by is not granted for writing, so it
-- is always the session's own id (its default); the check makes sure it is there.
create policy "Signed-in people can add pending places"
  on public.places
  for insert
  to authenticated
  with check (status = 'pending' and created_by = (select auth.uid()));

-- The author may change their pending Place while it waits. status is not granted for
-- updating, so no one makes a Place approved this way: only approve_place does.
create policy "Authors can edit their pending places"
  on public.places
  for update
  to authenticated
  using (status = 'pending' and created_by = (select auth.uid()))
  with check (status = 'pending' and created_by = (select auth.uid()));

-- Approving and rejecting are the Organizers' alone. They run as functions, not as grants
-- on status or delete, so nothing else about a Place can be changed along the way.
-- Each raises insufficient_privilege for anyone else, and no_data_found when there is no
-- pending Place with that id (another Organizer has already handled it).

create function public.approve_place(place_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers approve submissions.' using errcode = 'insufficient_privilege';
  end if;
  -- The check against a second copy of a Place (ADR-0013) runs here too: a pending Place
  -- whose twin was approved meanwhile is refused.
  update public.places set status = 'approved' where id = place_id and status = 'pending';
  if not found then
    raise exception 'No Place waits for approval with this id.' using errcode = 'no_data_found';
  end if;
end;
$$;

create function public.reject_place(place_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_organizer()) then
    raise exception 'Only Organizers reject submissions.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.places where id = place_id and status = 'pending';
  if not found then
    raise exception 'No Place waits for approval with this id.' using errcode = 'no_data_found';
  end if;
end;
$$;

revoke execute on function public.approve_place(uuid) from public, anon;
revoke execute on function public.reject_place(uuid) from public, anon;
grant execute on function public.approve_place(uuid) to authenticated;
grant execute on function public.reject_place(uuid) to authenticated;
