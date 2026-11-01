-- Box photos in Supabase Storage. Apply manually via the Supabase SQL Editor.
--
-- When scanned items are saved to a box, the app keeps a compressed copy of
-- the scan photo at box-photos/<user_id>/<box_id>/<file>.jpg and records it
-- in boxes.photo_path. A newer scan replaces the older photo. The S3 upload
-- used for AI identify stays temporary (see TODO: S3 lifecycle rule).
--
-- Access mirrors the box: the owner can write, and anyone who can read the
-- box (owner, public box, or a grant) can view its photo.
--
-- Supabase blocks deleting storage objects from SQL, so the app removes a
-- box's photo before deleting the box, and all of a user's photos before
-- delete_own_account.

alter table public.boxes add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('box-photos', 'box-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- The box id from a box-photos object path, or null if the path doesn't
-- have the <user_id>/<box_id>/<file> shape.
create or replace function public.box_photo_box_id(object_name text)
returns uuid
language plpgsql
immutable
as $$
begin
  return ((storage.foldername(object_name))[2])::uuid;
exception
  when others then
    return null;
end;
$$;

drop policy if exists "box_photos_select_if_box_readable" on storage.objects;
drop policy if exists "box_photos_insert_owner" on storage.objects;
drop policy if exists "box_photos_update_owner" on storage.objects;
drop policy if exists "box_photos_delete_owner" on storage.objects;

create policy "box_photos_select_if_box_readable"
on storage.objects
for select
using (
  bucket_id = 'box-photos'
  and public.can_read_box(public.box_photo_box_id(name))
);

-- Writes need the caller's own folder and a box they own.
create policy "box_photos_insert_owner"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'box-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_box_owner(public.box_photo_box_id(name))
);

create policy "box_photos_update_owner"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'box-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- No box check, so photos of a box already deleted can still be cleaned up.
create policy "box_photos_delete_owner"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'box-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

notify pgrst, 'reload schema';
