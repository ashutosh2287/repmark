create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  updated_at timestamptz not null default now()
);

create table public.exercise_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise text not null,
  reps integer not null check (reps >= 0),
  duration integer not null check (duration >= 0),
  timestamp timestamptz not null default now()
);

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  target_calories numeric not null,
  protein_g numeric not null,
  carbs_g numeric not null,
  fats_g numeric not null,
  veg_only boolean not null default false,
  meals_count integer not null check (meals_count > 0),
  label text,
  notes text,
  plan jsonb not null
);

create index exercise_progress_user_time_idx on public.exercise_progress (user_id, timestamp desc);
create index meal_plans_user_time_idx on public.meal_plans (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.exercise_progress enable row level security;
alter table public.meal_plans enable row level security;

revoke all on public.profiles, public.exercise_progress, public.meal_plans from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert on public.exercise_progress to authenticated;
grant select, insert, update, delete on public.meal_plans to authenticated;

create policy "Read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Update own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
create policy "Read own exercise progress" on public.exercise_progress
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own exercise progress" on public.exercise_progress
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Manage own meal plans" on public.meal_plans
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create schema if not exists private;
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
