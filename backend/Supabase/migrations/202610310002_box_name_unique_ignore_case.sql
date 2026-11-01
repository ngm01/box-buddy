-- One box per name per owner, ignoring case. Apply manually via the Supabase
-- SQL Editor.
--
-- 202610280001 made (user_id, name) unique with an exact match, so "Garage"
-- and "garage" could coexist and look like duplicates in the list. Labels
-- now use short ids (202610310001), so renaming a box to resolve a clash is
-- safe.
--
-- If any clashes already exist, this stops and lists them. Rename or delete
-- one box in each group in the app, then run this again.

do $$
declare
  duplicates text;
begin
  select string_agg(format('%s / %s (%s boxes)', display_name, names, n), E'\n')
  into duplicates
  from (
    select max(display_name) as display_name,
           string_agg(name, ', ' order by name) as names,
           count(*) as n
    from public.boxes
    group by user_id, lower(name)
    having count(*) > 1
  ) d;

  if duplicates is not null then
    raise exception E'Box names that differ only in case must be resolved first:\n%', duplicates;
  end if;
end;
$$;

create unique index if not exists boxes_user_id_lower_name_key
  on public.boxes (user_id, lower(name));

drop index if exists public.boxes_user_id_name_key;
