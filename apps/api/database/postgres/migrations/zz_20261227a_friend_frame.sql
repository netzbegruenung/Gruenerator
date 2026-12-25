-- weekdays und push wirken nur bei Friends mit täglichem Rhythmus; bei Soli stehen sie ungenutzt.
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS push BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS weekdays SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5}'
  CHECK (cardinality(weekdays) > 0 AND weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]);
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS own JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE friend_prefs DROP CONSTRAINT IF EXISTS friend_prefs_run_hour_check;
ALTER TABLE friend_prefs ADD CONSTRAINT friend_prefs_run_hour_check CHECK (run_hour BETWEEN 5 AND 19);
-- Die alten Spalten bleiben bis zu einem späteren Release liegen.
UPDATE friend_prefs SET own = jsonb_build_object(
  'sharepic', sharepic, 'anniversaries', anniversaries, 'landesverband', landesverband,
  'platforms', to_jsonb(platforms), 'postsFor', posts_for, 'account', account)
WHERE friend_id = 'social' AND own = '{}'::jsonb;
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ;
