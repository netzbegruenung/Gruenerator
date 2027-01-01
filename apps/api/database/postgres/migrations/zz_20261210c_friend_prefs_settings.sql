-- Grünerator Friends: Einstellungen je Person und Friend (Tab „Grünerator Friends").
-- Fehlt die Zeile, gelten die Vorgaben unten — dieselben wie in friendPrefs.ts.
--
-- email          die proaktive Nachricht auch per Mail (Opt-in)
-- sharepic       der Nachricht einen Sharepic-Entwurf beilegen (Opt-in)
-- run_hour       frühestens zu dieser Stunde (Europe/Berlin); NULL = ab 8 Uhr
-- anniversaries  „Heute vor einem Jahr"-Posts mitlesen
-- landesverband  Kürzel der Social-Posts ('HE' …) oder 'none'; NULL = aus den Rollen
-- platforms      gelesene Plattformen
-- tone           Ton der Nachricht
-- posts_for      wofür die Person postet („Ratsfraktion Hennef"); NULL = aus den Rollen
-- account        eigener Account-Name, nur als Hintergrund
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS email BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS sharepic BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS run_hour SMALLINT CHECK (run_hour BETWEEN 8 AND 19);
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS anniversaries BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS landesverband TEXT;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS platforms TEXT[] NOT NULL DEFAULT ARRAY['instagram', 'facebook'];
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS tone TEXT NOT NULL DEFAULT 'locker' CHECK (tone IN ('locker', 'sachlich', 'knapp'));
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS posts_for TEXT;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS account TEXT;
