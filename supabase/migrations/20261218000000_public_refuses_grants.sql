-- A public feature refuses a tick or a grant.
--
-- 20261023010000_public_beats_override.sql made public absolute: it beats every stack and
-- every override, making a feature public deletes its ticks and overrides, and the role
-- and person screens stop listing it. But `set_role_feature` and `set_user_feature` still
-- wrote whatever they were handed — a screen opened before the feature went public, or a
-- call from outside the screens, could put a row back. It would change nothing today, and
-- it would come back without a word the day the feature went private again, which is the
-- very thing the deletes there exist to stop.
--
-- So both refuse to *add* to a public feature. Taking away stays allowed — a delete
-- leaves nothing behind to come back — and so does an override that revokes, since that
-- is a row as well: `p_granted` false is refused too, only null (inherit) passes.
--
-- The check reads the feature's row `for share`. Without the lock a `set_feature(…,
-- 'public')` running beside this could clear the rows, commit, and then watch this insert
-- one back that was checked against the private row it saw first. With it, one waits for
-- the other: `set_feature` updates that row, and an update and a share lock exclude.
--
-- The sentence is the one the admin screen shows, since the screens put the server's
-- refusal in front of the admin as it came.

create or replace function set_user_feature(p_user_id uuid, p_key text, p_granted boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_caller uuid := require_admin();
  v_vis    text;
begin
  if p_granted is null then
    delete from user_features where user_id = p_user_id and feature_key = p_key;
  else
    -- Locked unconditionally, then tested: a `for share` on a query filtered by
    -- visibility locks only rows that pass the filter, and the private row a concurrent
    -- `set_feature(…, 'public')` is rewriting would not.
    select visibility into v_vis from features where key = p_key for share;
    if v_vis = 'public' then
      raise exception 'This feature is public — everybody has it. Make it private first.';
    end if;
    insert into user_features (user_id, feature_key, granted)
    values (p_user_id, p_key, p_granted)
    on conflict (user_id, feature_key) do update set granted = excluded.granted;
  end if;
  perform guard_admin_floor(v_caller);
end;
$$;

create or replace function set_role_feature(p_role text, p_key text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_caller uuid := require_admin();
  v_vis    text;
begin
  if p_on then
    -- Locked unconditionally, then tested: a `for share` on a query filtered by
    -- visibility locks only rows that pass the filter, and the private row a concurrent
    -- `set_feature(…, 'public')` is rewriting would not.
    select visibility into v_vis from features where key = p_key for share;
    if v_vis = 'public' then
      raise exception 'This feature is public — everybody has it. Make it private first.';
    end if;
    insert into role_features (role_key, feature_key) values (p_role, p_key)
    on conflict do nothing;
  else
    delete from role_features where role_key = p_role and feature_key = p_key;
  end if;
  perform guard_admin_floor(v_caller);
end;
$$;
