-- Abschnitte eines Landesverbands-Rezepts, die der Landesverband selbst pflegt
-- (services/landesverband/recipeSections.ts). Die Vorlage steht im internen
-- Repo zwischen {{lv:abschnitt …}}-Marken; hier liegt nur, was ein Verband
-- davon abweichend geschrieben hat.
CREATE TABLE IF NOT EXISTS landesverband_recipe_sections (
  landesverband_id  TEXT NOT NULL REFERENCES landesverbaende(id) ON DELETE CASCADE,
  skill_mention     TEXT NOT NULL,
  section_key       TEXT NOT NULL,
  body              TEXT NOT NULL,
  -- Fingerabdruck der Vorlage beim Speichern: weicht er von der heutigen
  -- Vorlage ab, wurde die Vorlage seither geändert.
  base_hash         TEXT NOT NULL,
  updated_by        UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (landesverband_id, skill_mention, section_key)
);

-- Jede Änderung, auch das Zurücksetzen (body NULL). Ohne Verlauf wäre ein
-- Fehlgriff in einem über Monate gepflegten Text nicht rückgängig zu machen.
CREATE TABLE IF NOT EXISTS landesverband_recipe_section_history (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landesverband_id  TEXT NOT NULL REFERENCES landesverbaende(id) ON DELETE CASCADE,
  skill_mention     TEXT NOT NULL,
  section_key       TEXT NOT NULL,
  body              TEXT,
  updated_by        UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_landesverband_recipe_section_history_recipe
  ON landesverband_recipe_section_history(landesverband_id, skill_mention, created_at DESC);
