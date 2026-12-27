create table public.workout_log (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  id uuid not null,
  kind text not null check (kind in ('session', 'routine')),
  workout_date date not null,
  version integer not null default 1 check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 100000),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index workout_log_history on public.workout_log (user_id, kind, workout_date desc, id);
alter table public.workout_log enable row level security;
revoke all on public.workout_log from public, anon, authenticated;
grant select, insert, update, delete on public.workout_log to authenticated;
create policy "Manage own workouts" on public.workout_log
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
