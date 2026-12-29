insert into auth.users values
 ('00000000-0000-4000-8000-000000000001','{"full_name":"Synthetic A"}'),
 ('00000000-0000-4000-8000-000000000002','{"full_name":"Synthetic B"}');

insert into public.workout_log(user_id,id,kind,workout_date,payload) values
 ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','session','2026-12-28',
 '{"id":"10000000-0000-4000-8000-000000000001","kind":"session","title":"Fixture","date":"2026-12-28","timeZone":"Asia/Kolkata","minutes":40,"durationMs":2400000,"notes":"","exercises":[{"id":"20000000-0000-4000-8000-000000000001","name":"Single-arm dumbbell row","mode":"weighted","perSide":true,"sets":[{"id":"30000000-0000-4000-8000-000000000001","reps":8,"loadKg":20,"seconds":null,"done":true,"side":"left","startMs":1000,"endMs":11000},{"id":"30000000-0000-4000-8000-000000000002","reps":9,"loadKg":22,"seconds":null,"done":true,"side":"right","startMs":71000,"endMs":81000}]}]}'),
 ('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','session','2026-12-28','{"title":"Other owner"}');

insert into public.gym_attendance values
 ('00000000-0000-4000-8000-000000000001','2026-12-28'),
 ('00000000-0000-4000-8000-000000000002','2026-12-27');
insert into public.exercise_progress(user_id,exercise,reps,duration) values
 ('00000000-0000-4000-8000-000000000001','pushup',10,30),
 ('00000000-0000-4000-8000-000000000002','squat',12,40);
insert into public.meal_plans(user_id,target_calories,protein_g,carbs_g,fats_g,meals_count,plan) values
 ('00000000-0000-4000-8000-000000000001',2000,100,200,60,3,'{"items":[]}'),
 ('00000000-0000-4000-8000-000000000002',2100,110,210,65,3,'{"items":[]}');
insert into storage.objects(bucket_id,name) values
 ('profile-photos','00000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000001.jpg'),
 ('profile-photos','00000000-0000-4000-8000-000000000002/40000000-0000-4000-8000-000000000002.jpg');
update public.profiles set avatar_path='00000000-0000-4000-8000-000000000001/40000000-0000-4000-8000-000000000001.jpg',
 fitness_profile='{"age":30,"weightKg":75}' where id='00000000-0000-4000-8000-000000000001';
