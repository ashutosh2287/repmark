-- An unexpired access token belonging to a removed user must not create photos.
alter policy "Upload own profile photos" on storage.objects
with check (
  bucket_id = 'profile-photos'
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.jpg$')
  and exists (select 1 from public.profiles where id = (select auth.uid()))
);
