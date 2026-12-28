create table public.gym_attendance (
  user_id uuid not null references auth.users (id) on delete cascade,
  visit_date date not null,
  primary key (user_id, visit_date)
);

alter table public.gym_attendance enable row level security;
revoke all on public.gym_attendance from public, anon, authenticated;
grant select, insert, delete on public.gym_attendance to authenticated;

create policy "Read own gym attendance" on public.gym_attendance for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Mark own gym attendance" on public.gym_attendance for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Clear own gym attendance" on public.gym_attendance for delete to authenticated
  using ((select auth.uid()) = user_id);
