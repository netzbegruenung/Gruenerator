-- Sites-Blog: ein Artikel zeigt auf ein Dokument, der Text lebt dort. `text_hash` ist die
-- Prüfsumme des Dokument-HTML (schreibt Hocuspocus), `published_text_hash` die des
-- veröffentlichten Stands. `title` und `body` fallen in einer späteren Migration weg.
ALTER TABLE site_posts
    ADD COLUMN IF NOT EXISTS document_id UUID REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS text_hash TEXT,
    ADD COLUMN IF NOT EXISTS published_text_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS site_posts_document_unique
    ON site_posts (document_id) WHERE deleted_at IS NULL;

-- Die Adresse bleibt leer, bis jemand sie setzt; eindeutig sind nur vergebene Adressen.
DROP INDEX IF EXISTS site_posts_slug_unique;
CREATE UNIQUE INDEX site_posts_slug_unique
    ON site_posts (site_id, slug) WHERE deleted_at IS NULL AND slug <> '';
