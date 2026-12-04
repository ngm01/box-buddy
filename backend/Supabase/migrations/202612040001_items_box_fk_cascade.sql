-- Deleting a box failed whenever it had items:
--   insert or update on table "items" violates foreign key constraint
--   "items_box_id_fkey"
-- The constraint (created in the dashboard, not in a migration) was
-- ON DELETE SET DEFAULT, so Postgres tried to point the items at a default
-- box id that doesn't exist. A box's items belong to it, so delete them with
-- the box.

begin;

alter table public.items drop constraint if exists items_box_id_fkey;

alter table public.items
  add constraint items_box_id_fkey
  foreign key (box_id) references public.boxes(id) on delete cascade;

commit;
