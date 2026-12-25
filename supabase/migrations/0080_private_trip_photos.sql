-- يلا نسافر: photos of private trip documents stay private
-- The app uploaded the photo of a "personal" document (a passport, an ID) into
-- the trip's shared folder, where every member of the trip could open it. New
-- photos go to the owner's private folder; this covers the ones already there,
-- and app versions that still upload to the shared folder.

-- Members can't see each other's private documents, so the check has to look
-- past row security. It answers only yes or no.
create or replace function public.is_others_private_trip_photo(_path text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.trip_documents d
    where d.file_url = _path and d.visibility = 'private' and d.owner_id <> auth.uid()
  );
$$;
revoke all on function public.is_others_private_trip_photo(text) from public, anon;
grant execute on function public.is_others_private_trip_photo(text) to authenticated;

create index if not exists trip_documents_file_url_idx on public.trip_documents (file_url) where file_url is not null;

drop policy if exists "trip members read shared trip documents" on storage.objects;
create policy "trip members read shared trip documents" on storage.objects for select
  to authenticated using (
    bucket_id = 'trip-documents'
    and (storage.foldername(name))[2] = 'shared'
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
    and not public.is_others_private_trip_photo(name)
  );

drop policy if exists "owner deletes own trip documents" on storage.objects;
create policy "owner deletes own trip documents" on storage.objects for delete
  to authenticated using (
    bucket_id = 'trip-documents'
    and (
      ((storage.foldername(name))[2] = 'private' and (storage.foldername(name))[3] = auth.uid()::text)
      or (
        (storage.foldername(name))[2] = 'shared'
        and public.is_trip_member((storage.foldername(name))[1]::uuid)
        and not public.is_others_private_trip_photo(name)
      )
    )
  );
