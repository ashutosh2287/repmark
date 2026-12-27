alter table public.profiles
  add column fitness_profile jsonb not null default '{}'::jsonb
    check (jsonb_typeof(fitness_profile) = 'object' and octet_length(fitness_profile::text) <= 4096),
  add column profile_version integer not null default 0,
  add column avatar_path text check (avatar_path is null or avatar_path ~ ('^' || id::text || '/[0-9a-f-]{36}\.jpg$'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 524288, array['image/jpeg']);

create policy "Read own profile photos" on storage.objects for select to authenticated
using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Upload own profile photos" on storage.objects for insert to authenticated
with check (bucket_id = 'profile-photos' and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.jpg$'));

create policy "Remove unused profile photos" on storage.objects for delete to authenticated
using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and not exists (select 1 from public.profiles where id = (select auth.uid()) and avatar_path = name));
