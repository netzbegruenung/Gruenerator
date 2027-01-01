-- Sites-Blog: ein Artikel ist ein Dokument, Titel und Text leben dort. `text_hash` ist die
-- Prüfsumme des Dokument-HTML (schreibt Hocuspocus), `published_text_hash` die des
-- veröffentlichten Stands.
ALTER TABLE site_posts
    ADD COLUMN IF NOT EXISTS document_id UUID REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS text_hash TEXT,
    ADD COLUMN IF NOT EXISTS published_text_hash TEXT;

-- Zeilen ohne Dokument stammen aus der Zeit vor dem Blog-Start (nur Testdaten).
DELETE FROM site_posts WHERE document_id IS NULL;
ALTER TABLE site_posts
    ALTER COLUMN document_id SET NOT NULL,
    DROP COLUMN IF EXISTS title,
    DROP COLUMN IF EXISTS body;

CREATE UNIQUE INDEX IF NOT EXISTS site_posts_document_unique
    ON site_posts (document_id) WHERE deleted_at IS NULL;

-- Die Adresse bleibt leer, bis jemand sie setzt; eindeutig sind nur vergebene Adressen.
DROP INDEX IF EXISTS site_posts_slug_unique;
CREATE UNIQUE INDEX IF NOT EXISTS site_posts_slug_unique
    ON site_posts (site_id, slug) WHERE deleted_at IS NULL AND slug <> '';
