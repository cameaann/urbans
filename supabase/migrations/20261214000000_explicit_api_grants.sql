-- Grant the Data API roles what they use, table by table, instead of relying on Supabase's
-- default grants. Supabase projects created since 30 May 2026 no longer give anon,
-- authenticated and service_role access to new tables in public, and existing projects
-- lose the default on 30 October 2026
-- (https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).
-- Where the defaults still apply, these grants change nothing.
--
-- Row-level security still decides which rows each role reaches; a grant only lets the
-- role ask. places is already granted to anon and authenticated column by column.

-- The seed command and tests arrange data with the service key.
grant select, insert, update, delete on public.places to service_role;
grant select, insert, update, delete on public.past_meetups to service_role;
grant select, insert, update, delete on public.organizers to service_role;

-- Past meetups are public; nobody writes them through the API but the service key (ADR-0010).
grant select on public.past_meetups to anon, authenticated;

-- A signed-in person may see whether they are an Organizer (its policy is for authenticated).
grant select on public.organizers to authenticated;
