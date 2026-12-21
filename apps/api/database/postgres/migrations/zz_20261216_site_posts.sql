-- Sites-Blog: Artikel, Kategorien und Schlagwörter je Website (services/sites/blog/).
-- Arbeitsstand in Spalten, der öffentliche Stand eingefroren in `published` (wie
-- user_sites.published_snapshot). `rev` schützt vor stillem Überschreiben (409 SITE_POST_CHANGED).
-- Kategorien und Schlagwörter wirken sofort, sie haben keinen Entwurfsstand.
CREATE TABLE IF NOT EXISTS site_posts (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id           UUID NOT NULL REFERENCES user_sites(id) ON DELETE CASCADE,
    slug              TEXT NOT NULL,
    rev               INTEGER NOT NULL DEFAULT 1,
    status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    title             TEXT NOT NULL DEFAULT '',
    excerpt           TEXT NOT NULL DEFAULT '',
    body              JSONB NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}',
    cover_image       TEXT NOT NULL DEFAULT '',
    cover_image_focus JSONB,
    author_name       TEXT NOT NULL DEFAULT '',
    meta_description  TEXT NOT NULL DEFAULT '',
    published         JSONB,
    published_at      TIMESTAMPTZ,
    created_by        UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at        TIMESTAMPTZ
);

-- Nur unter lebenden Zeilen: ein Artikel im Papierkorb blockiert seine Adresse nicht.
CREATE UNIQUE INDEX IF NOT EXISTS site_posts_slug_unique
    ON site_posts (site_id, slug) WHERE deleted_at IS NULL;
-- Für den Purge des Papierkorbs (trashSchema.db.vitest.ts verlangt ihn je Papierkorb-Tabelle).
CREATE INDEX IF NOT EXISTS idx_site_posts_trashed
    ON site_posts (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS site_posts_published
    ON site_posts (site_id, published_at DESC) WHERE deleted_at IS NULL AND status = 'published';

CREATE TABLE IF NOT EXISTS site_terms (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id    UUID NOT NULL REFERENCES user_sites(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('category', 'tag')),
    slug       TEXT NOT NULL,
    name       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (site_id, kind, slug)
);

CREATE TABLE IF NOT EXISTS site_post_terms (
    post_id UUID NOT NULL REFERENCES site_posts(id) ON DELETE CASCADE,
    term_id UUID NOT NULL REFERENCES site_terms(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, term_id)
);
CREATE INDEX IF NOT EXISTS site_post_terms_term ON site_post_terms (term_id);
