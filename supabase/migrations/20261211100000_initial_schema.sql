create extension if not exists pgcrypto;

create type public.game_mode as enum ('americano', 'mexicano');
create type public.session_status as enum ('draft', 'active', 'finished');
create type public.round_status as enum ('pending', 'active', 'finished');
create type public.match_status as enum ('pending', 'finished');
create type public.member_role as enum ('owner', 'viewer');

create function public.generate_session_pin()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ', 1 + floor(random() * 30)::int, 1), '')
  from generate_series(1, 6);
$$;

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  pin text not null default public.generate_session_pin() unique,
  mode public.game_mode not null,
  status public.session_status not null default 'draft',
  court_count integer not null check (court_count between 1 and 20),
  points_per_match integer not null default 16 check (points_per_match between 1 and 100),
  bye_points integer check (bye_points between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.session_members (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'viewer',
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  seed integer not null check (seed >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (session_id, name),
  unique (session_id, seed)
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  number integer not null check (number > 0),
  status public.round_status not null default 'pending',
  created_at timestamptz not null default now(),
  unique (session_id, number)
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  court integer not null check (court > 0),
  team_a_player_1 uuid not null references public.players(id),
  team_a_player_2 uuid not null references public.players(id),
  team_b_player_1 uuid not null references public.players(id),
  team_b_player_2 uuid not null references public.players(id),
  score_a integer check (score_a >= 0),
  score_b integer check (score_b >= 0),
  status public.match_status not null default 'pending',
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (round_id, court),
  check (
    team_a_player_1 <> team_a_player_2
    and team_a_player_1 <> team_b_player_1
    and team_a_player_1 <> team_b_player_2
    and team_a_player_2 <> team_b_player_1
    and team_a_player_2 <> team_b_player_2
    and team_b_player_1 <> team_b_player_2
  )
);

create table public.round_byes (
  session_id uuid not null references public.sessions(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  primary key (round_id, player_id)
);

create index players_session_id_idx on public.players(session_id);
create index rounds_session_id_idx on public.rounds(session_id);
create index matches_session_id_idx on public.matches(session_id);
create index matches_round_id_idx on public.matches(round_id);
create index round_byes_session_id_idx on public.round_byes(session_id);
create index session_members_user_id_idx on public.session_members(user_id);

create function public.is_session_member(target_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.session_members
    where session_id = target_session_id
      and user_id = auth.uid()
  );
$$;

create function public.owns_session(target_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sessions
    where id = target_session_id
      and owner_id = auth.uid()
  );
$$;

create function public.add_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.session_members(session_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

create trigger add_owner_membership_after_session_insert
after insert on public.sessions
for each row execute function public.add_owner_membership();

create function public.join_session(input_pin text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_session_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select id into target_session_id
  from public.sessions
  where pin = upper(trim(input_pin));

  if target_session_id is null then
    raise exception 'Session not found';
  end if;

  insert into public.session_members(session_id, user_id, role)
  values (target_session_id, auth.uid(), 'viewer')
  on conflict (session_id, user_id) do nothing;

  return target_session_id;
end;
$$;

create function public.set_match_score(
  target_match_id uuid,
  input_score_a integer,
  input_score_b integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_session_id uuid;
  required_total integer;
begin
  select m.session_id, s.points_per_match
  into target_session_id, required_total
  from public.matches m
  join public.sessions s on s.id = m.session_id
  where m.id = target_match_id;

  if target_session_id is null or not public.is_session_member(target_session_id) then
    raise exception 'Match not found';
  end if;

  if input_score_a < 0
    or input_score_b < 0
    or input_score_a + input_score_b <> required_total then
    raise exception 'Invalid score';
  end if;

  update public.matches
  set score_a = input_score_a,
      score_b = input_score_b,
      status = 'finished',
      updated_by = auth.uid(),
      updated_at = now()
  where id = target_match_id;

  if not exists (
    select 1
    from public.matches
    where round_id = (select round_id from public.matches where id = target_match_id)
      and status = 'pending'
  ) then
    update public.rounds
    set status = 'finished'
    where id = (select round_id from public.matches where id = target_match_id);

    update public.rounds
    set status = 'active'
    where session_id = target_session_id
      and status = 'pending'
      and number = (
        select number + 1
        from public.rounds
        where id = (select round_id from public.matches where id = target_match_id)
      );
  end if;
end;
$$;

alter table public.sessions enable row level security;
alter table public.session_members enable row level security;
alter table public.players enable row level security;
alter table public.rounds enable row level security;
alter table public.matches enable row level security;
alter table public.round_byes enable row level security;

create policy "Members can read sessions"
on public.sessions for select
using (owner_id = auth.uid() or public.is_session_member(id));

create policy "Authenticated users can create sessions"
on public.sessions for insert
to authenticated
with check (owner_id = auth.uid());

create policy "Owners can update sessions"
on public.sessions for update
using (public.owns_session(id))
with check (public.owns_session(id));

create policy "Owners can delete sessions"
on public.sessions for delete
using (public.owns_session(id));

create policy "Members can read memberships"
on public.session_members for select
using (public.is_session_member(session_id));

create policy "Members can read players"
on public.players for select
using (public.is_session_member(session_id));

create policy "Owners can manage players"
on public.players for all
using (public.owns_session(session_id))
with check (public.owns_session(session_id));

create policy "Members can read rounds"
on public.rounds for select
using (public.is_session_member(session_id));

create policy "Owners can manage rounds"
on public.rounds for all
using (public.owns_session(session_id))
with check (public.owns_session(session_id));

create policy "Members can read matches"
on public.matches for select
using (public.is_session_member(session_id));

create policy "Owners can manage matches"
on public.matches for all
using (public.owns_session(session_id))
with check (public.owns_session(session_id));

create policy "Members can read round byes"
on public.round_byes for select
using (public.is_session_member(session_id));

create policy "Owners can manage round byes"
on public.round_byes for all
using (public.owns_session(session_id))
with check (public.owns_session(session_id));

revoke execute on function public.join_session(text) from public, anon;
revoke execute on function public.set_match_score(uuid, integer, integer) from public, anon;
grant execute on function public.join_session(text) to authenticated;
grant execute on function public.set_match_score(uuid, integer, integer) to authenticated;

alter publication supabase_realtime add table public.sessions;
alter publication supabase_realtime add table public.players;
alter publication supabase_realtime add table public.rounds;
alter publication supabase_realtime add table public.matches;
alter publication supabase_realtime add table public.round_byes;
