-- Was LV-Admins (landesverband_admins) im Einstellungsreiter ihres
-- Landesverbands pflegen. Alle vier Bausteine landen über
-- services/recipes/resolveRecipeBody.ts in den Rezepten des Verbands.

-- Zitatgeber*innen der Partei-Pressemitteilungen ({{lv:zitatgeber}}).
-- Nur aktuelle Personen: wer nicht mehr spricht, wird gelöscht.
CREATE TABLE IF NOT EXISTS landesverband_spokespeople (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landesverband_id  TEXT NOT NULL REFERENCES landesverbaende(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  role_title        TEXT NOT NULL,
  note              TEXT,
  position          INTEGER NOT NULL DEFAULT 0,
  updated_by        UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_landesverband_spokespeople_lv
  ON landesverband_spokespeople(landesverband_id, position);

-- Lage im Land ({{lv:lage}}). NULL heißt „nicht gepflegt".
ALTER TABLE landesverbaende ADD COLUMN IF NOT EXISTS head_of_government TEXT;
ALTER TABLE landesverbaende ADD COLUMN IF NOT EXISTS coalition TEXT;
ALTER TABLE landesverbaende ADD COLUMN IF NOT EXISTS in_state_parliament BOOLEAN;

-- Reichweite einer Vorgabe bzw. Freigabe:
--   'members' = alle mit profiles.landesverband_id = Verband
--   'lgs'     = nur aktive Mitglieder des LV-Projekts (groups.auto_landesverband),
--               also die Landesgeschäftsstelle mit bestätigter LV-Mail
-- Vorgaben je Rezept, angehängt an den Rezeptrumpf.
CREATE TABLE IF NOT EXISTS landesverband_recipe_notes (
  landesverband_id  TEXT NOT NULL REFERENCES landesverbaende(id) ON DELETE CASCADE,
  skill_mention     TEXT NOT NULL,
  note              TEXT NOT NULL,
  audience          TEXT NOT NULL DEFAULT 'members' CHECK (audience IN ('members', 'lgs')),
  updated_by        UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (landesverband_id, skill_mention)
);

-- Eigene Rezepte (user_text_forms), die ein LV-Admin mit dem ganzen
-- Landesverband teilt. Verweis wie group_content_shares, kein Kopie.
CREATE TABLE IF NOT EXISTS landesverband_recipe_shares (
  landesverband_id  TEXT NOT NULL REFERENCES landesverbaende(id) ON DELETE CASCADE,
  text_form_id      UUID NOT NULL REFERENCES user_text_forms(id) ON DELETE CASCADE,
  shared_by         UUID REFERENCES profiles(id) ON DELETE SET NULL,
  source_group_id   UUID REFERENCES groups(id) ON DELETE SET NULL,
  audience          TEXT NOT NULL DEFAULT 'members' CHECK (audience IN ('members', 'lgs')),
  shared_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (landesverband_id, text_form_id)
);

CREATE INDEX IF NOT EXISTS idx_landesverband_recipe_shares_form
  ON landesverband_recipe_shares(text_form_id);

