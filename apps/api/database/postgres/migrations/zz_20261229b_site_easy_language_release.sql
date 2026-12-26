-- Leichte Sprache: der Stand der Website hinter dem freigeschalteten Text (source_hash gehört zum
-- Entwurf) und was die Prüfung am Entwurf offen ließ.
ALTER TABLE site_language_versions ADD COLUMN IF NOT EXISTS published_hash text;
ALTER TABLE site_language_versions ADD COLUMN IF NOT EXISTS draft_check text;
UPDATE site_language_versions SET published_hash = source_hash
WHERE published_text IS NOT NULL AND published_hash IS NULL;
