-- „Next“ schaltet auch Websites frei. Die Freischaltung bleibt profiles.sites_unlocked;
-- der Eintrag in early_access_requests sagt immer dasselbe (services/earlyAccess/). Wer
-- schon freigeschaltet ist, bekommt ihn hier.
INSERT INTO early_access_requests (user_id, feature, granted_at)
SELECT id, 'sites', NOW() FROM profiles WHERE sites_unlocked
ON CONFLICT (user_id, feature) DO UPDATE
   SET granted_at = COALESCE(early_access_requests.granted_at, EXCLUDED.granted_at);
