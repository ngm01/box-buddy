-- Lets a user change their username (display name). Apply manually via the
-- Supabase SQL Editor, after 202610310001_box_short_id.sql.
--
-- The name lives in three places, all updated in one transaction:
--   - profiles.display_name, which enforces uniqueness
--     (202610210001_signup_display_name.sql)
--   - boxes.display_name on each of the user's boxes, used to resolve
--     /boxes/:display_name/:box_name
--   - auth.users user metadata, which the app reads as the username
-- The client refreshes its session afterwards to pick up the new metadata.
--
-- Old /boxes/<old name>/... links stop resolving. Printed labels are not
-- affected: they use box short ids.
--
-- Returns the same { ok, code, message } shape as
-- validate_signup_display_name, so the form can show the message.

create or replace function public.change_display_name(p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_name text := trim(coalesce(p_display_name, ''));
  validation jsonb;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated',
      'message', 'Sign in to change your display name.');
  end if;

  if exists (select 1 from public.profiles where id = uid and display_name = new_name) then
    return jsonb_build_object('ok', false, 'code', 'display_name_unchanged',
      'message', 'That is already your display name.');
  end if;

  validation := public.validate_signup_display_name(new_name);
  if not (validation ->> 'ok')::boolean then
    return validation;
  end if;

  begin
    -- Upsert: users skipped by the profiles backfill have no row yet.
    insert into public.profiles (id, display_name, email)
    select uid, new_name, u.email from auth.users u where u.id = uid
    on conflict (id) do update set display_name = excluded.display_name;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'code', 'display_name_taken',
        'message', 'That display name is already taken.');
  end;

  update public.boxes set display_name = new_name where user_id = uid;

  update auth.users
  set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
                           || jsonb_build_object('display_name', new_name)
  where id = uid;

  return jsonb_build_object('ok', true, 'display_name', new_name);
end;
$$;

revoke execute on function public.change_display_name(text) from public, anon;
grant execute on function public.change_display_name(text) to authenticated;
