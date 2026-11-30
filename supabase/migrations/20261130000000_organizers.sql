-- Organizers (issue #7): Participants who also run meetups and approve submissions.
-- Registration is open, so every signed-in person is a Participant; a row here makes
-- one an Organizer. Rows are added by hand in the database (see README); there is no
-- UI for assigning roles, and no policy lets anyone but the database owner write here.

create table public.organizers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.organizers enable row level security;

-- Who the Organizers are is not public. A signed-in person may see only their own row.
create policy "People can see whether they are an Organizer"
  on public.organizers
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Whether the person making the request is an Organizer. For row-level security
-- policies on other tables; security definer so it reads this table whatever its policies.
create function public.is_organizer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.organizers where user_id = (select auth.uid()));
$$;

revoke execute on function public.is_organizer() from public;
grant execute on function public.is_organizer() to anon, authenticated;
