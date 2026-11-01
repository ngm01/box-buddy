-- Stable short ids for box QR codes. Apply manually via the Supabase SQL Editor.
--
-- QR labels used to encode /boxes/:display_name/:box_name, so renaming a box
-- or its owner broke every label printed for it. Labels now encode
-- /b/:short_id, which never changes. The app resolves it with
-- get_box_by_short_id and then shows the usual /boxes/... page.
--
-- Ids are 8 characters from a 32-letter alphabet with no look-alikes
-- (no i, l, o, u), so about 10^12 values: short enough for a small QR
-- code, too many to enumerate. A clash only fails that one insert.

create or replace function public.generate_box_short_id()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := '0123456789abcdefghjkmnpqrstvwxyz';
  bytes bytea := uuid_send(gen_random_uuid());
  result text := '';
begin
  -- Skip byte 6, which holds the uuid version, so all 8 bytes are random.
  for i in 0..8 loop
    if i <> 6 then
      result := result || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    end if;
  end loop;
  return result;
end;
$$;

alter table public.boxes add column if not exists short_id text;

update public.boxes set short_id = public.generate_box_short_id() where short_id is null;

alter table public.boxes
  alter column short_id set default public.generate_box_short_id(),
  alter column short_id set not null;

create unique index if not exists boxes_short_id_key on public.boxes (short_id);

-- Same 200/403/404 contract as get_box_access_status. The owner and box name
-- are returned only on 200, so a guessed id never reveals a private box's name.
create or replace function public.get_box_by_short_id(p_short_id text)
returns table(status_code int, reason text, box_id uuid, display_name text, box_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_box public.boxes%rowtype;
begin
  select * into found_box
  from public.boxes b
  where b.short_id = lower(trim(p_short_id));

  if not found then
    return query select 404, 'not_found', null::uuid, null::text, null::text;
    return;
  end if;

  if found_box.user_id = auth.uid()
     or found_box.access_level = 'public'
     or public.user_has_box_grant(found_box.id) then
    return query select 200, 'ok', found_box.id, found_box.display_name, found_box.name;
  else
    return query select 403, 'forbidden', null::uuid, null::text, null::text;
  end if;
end;
$$;

grant execute on function public.get_box_by_short_id(text) to anon, authenticated;

notify pgrst, 'reload schema';
