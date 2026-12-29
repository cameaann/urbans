-- Organizers add and delete Past meetups by hand (issue #13, ADR-0010). Participants do not:
-- there is no pending Past meetup. Editing one is out of scope, so nobody gets update.

alter table public.past_meetups
  alter column created_by set default auth.uid();

-- Who recorded a Past meetup says who the Organizers are, which is not public (see the
-- organizers migration). As on places, reading is granted column by column, without created_by.
-- FROM HERE ON, A NEW COLUMN ON past_meetups IS NOT READABLE UNTIL A MIGRATION GRANTS IT.
revoke all on public.past_meetups from anon, authenticated;
grant select (id, place_id, date, instagram_url, created_at) on public.past_meetups to anon, authenticated;
grant insert (place_id, date, instagram_url) on public.past_meetups to authenticated;
grant delete on public.past_meetups to authenticated;

-- A Past meetup is always at an approved Place (CONTEXT.md), and its date has come, by the
-- calendar in Helsinki, where the club meets.
create policy "Organizers can add past meetups at approved places"
  on public.past_meetups
  for insert
  to authenticated
  with check (
    (select public.is_organizer())
    and date <= (now() at time zone 'Europe/Helsinki')::date
    and exists (select 1 from public.places where places.id = place_id and places.status = 'approved')
  );

create policy "Organizers can delete past meetups"
  on public.past_meetups
  for delete
  to authenticated
  using ((select public.is_organizer()));
