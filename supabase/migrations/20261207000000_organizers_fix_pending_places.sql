-- An Organizer may fix a mistake in a pending Place before approving it, rather than
-- approving it with the mistake (it would be public until fixed) or rejecting it (the author
-- would have to start again, with no word on why).
-- status is not granted for updating, so the fix leaves the Place pending: only approve_place
-- makes it public.

create policy "Organizers can edit pending places"
  on public.places
  for update
  to authenticated
  using ((select public.is_organizer()) and status = 'pending')
  with check ((select public.is_organizer()) and status = 'pending');
