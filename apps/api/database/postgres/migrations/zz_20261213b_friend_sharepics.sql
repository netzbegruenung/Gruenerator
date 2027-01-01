-- Grünerator Friends: die vom Friend entworfenen Sharepics, eine Zeile je Entwurf.
-- Merkmale als Spalten (für Trends), die Variante selbst als JSON (zum Rendern in der
-- Admin-Galerie). Thema, Art, Landesverband und Locale stehen schon in friend_runs und
-- werden per Join gelesen, nicht doppelt gehalten. Gespeichert wird nur der Entwurf des
-- Friends, nie spätere Bearbeitungen der Person. Die Zeile fällt mit dem Lauf weg.
CREATE TABLE IF NOT EXISTS friend_sharepics (
    variant_id TEXT PRIMARY KEY,
    user_id UUID NOT NULL,
    friend_id TEXT NOT NULL,
    day DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    canvas_type TEXT NOT NULL,
    brand TEXT,
    format TEXT,
    thema TEXT,
    slide_count INTEGER NOT NULL,
    background_kind TEXT NOT NULL,
    item_types TEXT[] NOT NULL,
    text TEXT NOT NULL,
    text_chars INTEGER NOT NULL,
    variant JSONB NOT NULL,
    FOREIGN KEY (user_id, friend_id, day) REFERENCES friend_runs(user_id, friend_id, day) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_friend_sharepics_created ON friend_sharepics(created_at DESC, variant_id DESC);
CREATE INDEX IF NOT EXISTS idx_friend_sharepics_run ON friend_sharepics(user_id, friend_id, day);
