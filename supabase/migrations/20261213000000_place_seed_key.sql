-- Which seed list entry a Place came from (issue #18), so that rerunning the seed finds a
-- seeded Place even after an Organizer has renamed or moved it, instead of adding a second
-- copy under the old name. The key is the entry's name as the seed compares names: tidied
-- and in lower case. Null for Places that did not come from the seed list.
--
-- Only the seed command (the service key) reads or writes it: like created_by, it is not
-- granted to anon or authenticated, and Places are read column by column.
alter table public.places
  add column seed_key text unique;
