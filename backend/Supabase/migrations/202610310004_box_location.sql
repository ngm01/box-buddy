-- Optional location for boxes ("Garage", "Basement shelf 2"). Apply manually
-- via the Supabase SQL Editor.
--
-- Free text rather than a locations table: the box list groups boxes by
-- this value, and the app suggests the user's existing locations while
-- typing. Existing RLS on boxes covers the new column.

alter table public.boxes add column if not exists location text;

alter table public.boxes drop constraint if exists boxes_location_length;
alter table public.boxes
  add constraint boxes_location_length check (char_length(location) <= 60);

notify pgrst, 'reload schema';
