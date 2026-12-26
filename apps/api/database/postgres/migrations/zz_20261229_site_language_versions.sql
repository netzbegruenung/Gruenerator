-- Sprachfassungen einer Website: maschinelle Übersetzungen und die Seite in Leichter Sprache.
CREATE TABLE IF NOT EXISTS site_language_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES user_sites(id) ON DELETE CASCADE,
  language text NOT NULL,
  status text NOT NULL DEFAULT 'working',
  error text,
  -- Hash des deutschen Textes → { text, manual }; nur bei Übersetzungen.
  translations jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Nur Leichte Sprache: Markdown, öffentlich ist allein published_text.
  draft_text text,
  published_text text,
  -- Stand der Website, aus dem der Entwurf entstand.
  source_hash text,
  started_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, language)
);

-- Sprachen sind je Website aus, bis ein*e Admin sie einschaltet; der KI-Hinweis steht auf jeder
-- Übersetzung, bis ihn jemand abschaltet.
ALTER TABLE user_sites ADD COLUMN IF NOT EXISTS languages_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE user_sites ADD COLUMN IF NOT EXISTS translation_notice boolean NOT NULL DEFAULT true;
