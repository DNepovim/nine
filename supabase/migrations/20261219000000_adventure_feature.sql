-- `arcade` becomes `adventure`.
--
-- The player has read ADVENTURE (Czech VÝPRAVA) since the mode was renamed on screen; the
-- code kept `arcade` and documented the split as a trap. The code word now follows the
-- screen — the mode id, every identifier, and this key, which the client asks for by name
-- in `constants/features.ts`. A build that asks for `adventure` against a database that
-- only knows `arcade` hides the mode from everybody, so this ships before the build does.
--
-- ─── Why this is not `update features set key` ───────────────────────────────
-- The same reason as …_challenge_lab_rename.sql: `role_features.feature_key` and
-- `user_features.feature_key` reference `features (key)` with `on delete cascade` and no
-- `on update cascade`, so updating the key is refused. The key is inserted carrying the old
-- row's note and visibility, the grants are copied, and the old row is deleted — the
-- cascade taking whatever is left behind it.
--
-- `user_features.granted` is copied as it stands, true rows and false rows alike: a false
-- row is "this person must not see it", and dropping it would show them the mode.
--
-- No function names the key — the guards and the resolve read whatever key they are handed
-- — so nothing is redefined here. The file is applied as one transaction, so no reader ever
-- sees both keys or neither.

-- ─── The new key, carrying the old one's note and visibility ─────────────────
insert into features (key, note, visibility, created_at)
select 'adventure', f.note, f.visibility, f.created_at
  from features f
 where f.key = 'arcade';

-- ─── The grants, both tables ─────────────────────────────────────────────────
insert into role_features (role_key, feature_key)
select rf.role_key, 'adventure'
  from role_features rf
 where rf.feature_key = 'arcade'
    on conflict do nothing;

insert into user_features (user_id, feature_key, granted)
select uf.user_id, 'adventure', uf.granted
  from user_features uf
 where uf.feature_key = 'arcade'
    on conflict (user_id, feature_key) do update set granted = excluded.granted;

-- ─── And the old key goes, taking its own grants with it ─────────────────────
delete from features where key = 'arcade';
