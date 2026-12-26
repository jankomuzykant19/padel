-- Two scores saved at the same time each saw the other match as pending,
-- so the round never finished. Lock the round to serialize them.
create or replace function public.set_match_score(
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

  perform 1
  from public.rounds
  where id = (select round_id from public.matches where id = target_match_id)
  for update;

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
