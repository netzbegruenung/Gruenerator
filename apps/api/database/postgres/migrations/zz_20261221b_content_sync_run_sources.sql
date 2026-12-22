-- Zahlen je Quelle innerhalb eines Laufs (Admin-Panel „Auffälligkeiten“).
--
-- Ein Landesverband-Lauf fasst mehrere Quellen zusammen (Partei, Fraktion,
-- Beschlüsse …). In der Summe verschwindet eine Quelle, die still nichts mehr
-- findet: so blieb der Relaunch von gruene-bayern.de zwei Monate unbemerkt
-- (#6825). Ältere Zeilen behalten '[]' und werden als eine Quelle gelesen.
ALTER TABLE content_sync_runs
  ADD COLUMN IF NOT EXISTS sources JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Welche Befunde zuletzt per Mail gemeldet wurden: nur neue lösen eine Mail aus.
ALTER TABLE content_sync_settings
  ADD COLUMN IF NOT EXISTS notified_findings JSONB NOT NULL DEFAULT '[]'::jsonb;
