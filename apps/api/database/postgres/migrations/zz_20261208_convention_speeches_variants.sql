-- Kleines Poster und Vorschau-Reel je Rede, vom Export erzeugt. NULL bei
-- Exporten ohne diese Dateien; die Seite nimmt dann Poster bzw. Original-Reel.
ALTER TABLE convention_speeches
  ADD COLUMN IF NOT EXISTS poster_small_media_id uuid NULL REFERENCES system_media(id) ON DELETE RESTRICT;
ALTER TABLE convention_speeches
  ADD COLUMN IF NOT EXISTS preview_media_id uuid NULL REFERENCES system_media(id) ON DELETE RESTRICT;
