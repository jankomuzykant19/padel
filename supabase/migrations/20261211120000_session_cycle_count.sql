alter table public.sessions
  add column cycle_count integer not null default 1
  check (cycle_count between 1 and 5);
