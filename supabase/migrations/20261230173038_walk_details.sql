-- Existing walks and clients may omit the additional session measurements.
alter table public.walking_activity
  add column walk_details jsonb,
  add constraint walking_activity_details_object check (
    walk_details is null or (
      scope = 'walk' and jsonb_typeof(walk_details) = 'object'
      and octet_length(walk_details::text) <= 3000000
      and (not walk_details ? 'sharedRoute' or jsonb_typeof(walk_details->'sharedRoute') = 'array')
    )
  );
-- The existing owner-only RLS policies cover this column and its optional route.
