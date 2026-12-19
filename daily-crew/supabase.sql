-- Daily crew database setup for Supabase.
-- Paste this whole file into Supabase: SQL Editor > New query > Run. Running it twice is safe.
--
-- Who can see what:
--   * Your profile, task list and daily check-offs: only you can change them.
--   * Other people see them only if you share a group with them.
--   * A group's code is its invite: anyone signed in who has the code can join.
--   * Codes can't be listed or browsed; you only see groups you're in.
--   * Only the person who started a group can rename it or remove members.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nick text not null default '' check (char_length(nick) <= 30),
  tasks jsonb not null default '[]' check (jsonb_typeof(tasks) = 'array' and jsonb_array_length(tasks) <= 30),
  joined date not null default current_date
);

create table if not exists public.groups (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  name text not null check (char_length(name) between 1 and 40),
  owner uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  group_code text not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_code, user_id)
);
create index if not exists members_user_idx on public.members (user_id);

create table if not exists public.days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  d date not null,
  done jsonb not null default '[]' check (jsonb_typeof(done) = 'array' and jsonb_array_length(done) <= 30),
  full_day boolean not null default false,
  primary key (user_id, d)
);

create table if not exists public.cheers (
  group_code text not null references public.groups on delete cascade,
  from_id uuid not null default auth.uid() references auth.users on delete cascade,
  to_id uuid not null references auth.users on delete cascade,
  k text not null check (k in ('cheer', 'nudge')),
  d date not null,
  primary key (group_code, from_id, to_id, k, d)
);

-- Helpers used by the access rules. They run with owner rights so the rules don't loop.
create or replace function public.is_member(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where group_code = g and user_id = auth.uid());
$$;

create or replace function public.shares_group(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members a join members b on a.group_code = b.group_code
    where a.user_id = auth.uid() and b.user_id = u
  );
$$;

create or replace function public.is_owner(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from groups where code = g and owner = auth.uid());
$$;

-- Start a group: makes a fresh code, adds you as its first member, returns the code.
create or replace function public.create_group(gname text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text; tries int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  gname := left(btrim(coalesce(gname, '')), 40);
  if gname = '' then raise exception 'Give the group a name'; end if;
  if (select count(*) from members where user_id = auth.uid()) >= 20 then raise exception 'You can be in up to 20 groups'; end if;
  loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into c from generate_series(1, 6);
    exit when not exists (select 1 from groups where code = c);
    tries := tries + 1;
    if tries > 20 then raise exception 'Try again'; end if;
  end loop;
  insert into groups (code, name, owner) values (c, gname, auth.uid());
  insert into members (group_code, user_id) values (c, auth.uid());
  return c;
end $$;

-- Join with a code: returns the group's name, or null if no group has that code.
create or replace function public.join_group(c text) returns text
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  c := upper(btrim(coalesce(c, '')));
  if not exists (select 1 from groups where code = c) then return null; end if;
  if not is_member(c) then
    if (select count(*) from members where group_code = c) >= 50 then raise exception 'That group is full (50 people)'; end if;
    if (select count(*) from members where user_id = auth.uid()) >= 20 then raise exception 'You can be in up to 20 groups'; end if;
    insert into members (group_code, user_id) values (c, auth.uid());
  end if;
  return (select name from groups where code = c);
end $$;

revoke execute on function public.create_group(text), public.join_group(text) from public, anon;
grant execute on function public.create_group(text), public.join_group(text) to authenticated;

-- People can rename a group, but never change its code or who started it.
revoke update on public.groups from authenticated, anon;
grant update (name) on public.groups to authenticated;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.days enable row level security;
alter table public.cheers enable row level security;

drop policy if exists "read own or groupmates" on public.profiles;
drop policy if exists "create own" on public.profiles;
drop policy if exists "update own" on public.profiles;
create policy "read own or groupmates" on public.profiles for select to authenticated using (id = auth.uid() or shares_group(id));
create policy "create own" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "members read" on public.groups;
drop policy if exists "owner renames" on public.groups;
create policy "members read" on public.groups for select to authenticated using (is_member(code));
create policy "owner renames" on public.groups for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists "members read" on public.members;
drop policy if exists "leave or owner removes" on public.members;
create policy "members read" on public.members for select to authenticated using (is_member(group_code));
create policy "leave or owner removes" on public.members for delete to authenticated using (user_id = auth.uid() or is_owner(group_code));

drop policy if exists "read own or groupmates" on public.days;
drop policy if exists "write own" on public.days;
create policy "read own or groupmates" on public.days for select to authenticated using (user_id = auth.uid() or shares_group(user_id));
create policy "write own" on public.days for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "members read" on public.cheers;
drop policy if exists "members send" on public.cheers;
create policy "members read" on public.cheers for select to authenticated using (is_member(group_code));
create policy "members send" on public.cheers for insert to authenticated with check (from_id = auth.uid() and is_member(group_code));

-- Live updates: the app refreshes when any of these tables change.
alter table public.members replica identity full;
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['profiles', 'groups', 'members', 'days', 'cheers'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
