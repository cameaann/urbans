-- The address of a Place: street and number, postcode and city, as people write it,
-- e.g. "Kuusilahdenkuja 1, 00340 Helsinki". Two Places can share a name; the address
-- tells them apart. The app asks for one when a Place is added; seeded Places, and those
-- added before this column, have none until someone edits them.

alter table public.places
  add column address text check (length(btrim(address)) > 0);

-- Reading and writing places is granted column by column (see README, "Adding a column
-- to places"), so the new column must be granted like the others.
grant select (address) on public.places to anon, authenticated;
grant insert (address), update (address) on public.places to authenticated;
