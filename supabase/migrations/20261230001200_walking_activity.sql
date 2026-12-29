create table public.walking_activity (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  activity_date date not null,
  scope text not null check (scope in ('walk','daily')),
  steps integer check (steps between 0 and 200000),
  distance_m integer check (distance_m between 0 and 500000),
  duration_ms integer not null default 0 check (duration_ms between 0 and 86400000),
  mode text not null check (mode in ('manual','outdoor','indoor')),
  step_source text not null check (step_source in ('manual','motion','unknown')),
  distance_source text not null check (distance_source in ('manual','gps','estimated','unknown')),
  time_zone text not null check (length(time_zone) between 1 and 100),
  notes text not null default '' check (length(notes)<=1000),
  version integer not null default 1 check (version>0),
  primary key (user_id,id)
);
create index walking_activity_owner_date on public.walking_activity(user_id,activity_date desc,id);
create unique index walking_activity_daily on public.walking_activity(user_id,activity_date) where scope='daily';
alter table public.walking_activity enable row level security;
revoke all on public.walking_activity from anon,authenticated;
grant select,insert,update,delete on public.walking_activity to authenticated;
create policy "Manage own walking records" on public.walking_activity for all to authenticated
using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create table public.activity_goals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  steps integer not null default 6000 check (steps between 1 and 200000),
  distance_m integer not null default 4000 check (distance_m between 1 and 500000)
);
alter table public.activity_goals enable row level security;
revoke all on public.activity_goals from anon,authenticated;
grant select,insert,update,delete on public.activity_goals to authenticated;
create policy "Manage own activity goals" on public.activity_goals for all to authenticated
using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
