begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare n integer;
begin
  if (select count(*) from public.workout_log) <> 1
    or (select count(*) from public.profiles) <> 1
    or (select count(*) from public.meal_plans) <> 1
    or (select count(*) from public.exercise_progress) <> 1
    or (select count(*) from public.gym_attendance) <> 1
    or (select count(*) from storage.objects) <> 1 then
    raise exception 'Owner A visibility failed';
  end if;
  update public.workout_log set version=version+1 where version=1;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Owner CAS update failed'; end if;
  update public.workout_log set version=version+1 where version=1;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Stale revision was updated'; end if;
  delete from public.workout_log where user_id='00000000-0000-4000-8000-000000000002';
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Cross-owner deletion allowed'; end if;
  begin
    insert into public.gym_attendance values ('00000000-0000-4000-8000-000000000002','2026-12-29');
    raise exception 'Cross-owner insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.workout_log set user_id='00000000-0000-4000-8000-000000000002';
    raise exception 'Ownership reassignment allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.workout_log(user_id,id,kind,workout_date,payload)
    values ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','session','2026-12-28','{}');
    raise exception 'Duplicate workout ID allowed';
  exception when unique_violation then null; end;
  delete from storage.objects;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Attached or cross-owner photo removed'; end if;
  update public.profiles set avatar_path=null;
  delete from storage.objects;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Own detached photo cannot be removed'; end if;
  insert into storage.objects(bucket_id,name) values (
    'profile-photos','00000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000003.jpg');
  delete from storage.objects;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$
begin
  if (select count(*) from public.workout_log)<>1 or
     (select payload->>'title' from public.workout_log)<>'Other owner' or
     (select count(*) from storage.objects)<>1 then raise exception 'Owner B isolation failed'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform * from public.workout_log; raise exception 'Anonymous read allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from auth.users where id='00000000-0000-4000-8000-000000000001';
do $$
begin
  if (select count(*) from public.profiles)<>1 or
     (select count(*) from public.workout_log)<>1 or
     (select count(*) from public.gym_attendance)<>1 or
     (select count(*) from public.meal_plans)<>1 or
     (select count(*) from public.exercise_progress)<>1 then raise exception 'Account cascade failed'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
  begin
    insert into storage.objects(bucket_id,name) values (
      'profile-photos','00000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000004.jpg');
    raise exception 'Deleted owner can still add a photo';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS owner isolation, revision guard, unique key, photo policies and relational cascade';
