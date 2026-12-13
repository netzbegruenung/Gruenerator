-- Grünerator Friends: eigene Posts aus dem Daten-Export einer Plattform
-- (zuerst Instagram, „Informationen exportieren" als JSON). Der Browser liest
-- den Export und schickt nur Posts, Reels, Stories und die Kennzahlen-Dateien;
-- Direktnachrichten und alles andere verlassen den Rechner nie.
--
-- user_social_posts.post_key   Art plus Dateiname des ersten Mediums. Bleibt
--                              über Exporte gleich, ein zweiter Import ergänzt.
-- user_social_posts.caption    Bildunterschrift, leer bei Posts ohne Text.
-- user_social_insights.file    Name der Datei unter past_instagram_insights/;
--                              entries sind ihre Beschriftung-Wert-Paare in der
--                              Sprache des Kontos. Ein neuer Import ersetzt sie.
--
-- Hart gelöscht (Knopf „Import löschen"), Kontolöschung per Kaskade.
CREATE TABLE IF NOT EXISTS user_social_posts (
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('instagram')),
    post_key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('post', 'reel', 'story')),
    caption TEXT NOT NULL DEFAULT '',
    media_count SMALLINT NOT NULL DEFAULT 1,
    published_at TIMESTAMPTZ NOT NULL,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, platform, post_key)
);

CREATE INDEX IF NOT EXISTS idx_user_social_posts_published
    ON user_social_posts(user_id, published_at DESC);

CREATE TABLE IF NOT EXISTS user_social_insights (
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('instagram')),
    file TEXT NOT NULL,
    entries JSONB NOT NULL DEFAULT '[]'::jsonb,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, platform, file)
);
