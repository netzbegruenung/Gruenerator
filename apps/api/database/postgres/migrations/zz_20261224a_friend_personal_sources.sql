-- Grünerator Friends: eigene Quellen der Person. Alles ist ohne Zutun aus.
--
-- read_boards    der Tageslauf liest fällige Karten und neue Beiträge im verknüpften Projekt
-- cloud_folders  Ordner, in denen er nach neuen Dateien sieht: [{connectionId, path}]
-- read_calendar  er liest die nächsten Tage in den verbundenen Kalendern
-- connector_id   der Konnektor, den der Chat des Friends ohne @-Erwähnung nutzt
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS read_boards BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS cloud_folders JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS read_calendar BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE friend_prefs ADD COLUMN IF NOT EXISTS connector_id UUID REFERENCES mcp_servers(id) ON DELETE SET NULL;

-- Neue Art „eigenes": ein Vorschlag aus den eigenen Inhalten der Person.
ALTER TABLE friend_runs DROP CONSTRAINT IF EXISTS friend_runs_kind_check;
ALTER TABLE friend_runs ADD CONSTRAINT friend_runs_kind_check
  CHECK (kind IN ('jahrestag','landesverband','bund','eigenes'));
