-- Grünerator Friends: Merkmale je Vorschlag und Reaktions-Signale.
--
-- Spalten an friend_runs (je Vorschlag, vom Tageslauf geschrieben):
-- kind                 Art des Vorschlags (jahrestag | landesverband | bund)
-- topic                Thema aus topicCategorySchema; bewusst ohne CHECK, die Liste
--                      wächst additiv und wird im Code bewacht
-- landesverband        Kürzel des Landesverbands, aus dem der Vorschlag stammt
-- locale               'de-DE' | 'de-AT' aus profile.locale des Laufs
-- sharepic_variant_id  Variante des beigelegten Sharepic-Entwurfs (für edited_sharepic)
--
-- friend_signals: je Vorschlag und Art höchstens eine Zeile (Primärschlüssel).
-- „Gesehen" fehlt bewusst — es wäre nicht messbar und kein Zeichen von Nutzen.
-- Die Zeile hängt am Vorschlag und fällt mit ihm weg.
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS kind TEXT CHECK (kind IN ('jahrestag','landesverband','bund'));
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS topic TEXT;
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS landesverband TEXT;
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS locale TEXT CHECK (locale IN ('de-DE','de-AT'));
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS sharepic_variant_id TEXT;
CREATE INDEX IF NOT EXISTS idx_friend_runs_variant ON friend_runs(sharepic_variant_id) WHERE sharepic_variant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_friend_runs_thread_posted ON friend_runs(thread_id, day) WHERE outcome = 'posted';

CREATE TABLE IF NOT EXISTS friend_signals (
    user_id UUID NOT NULL,
    friend_id TEXT NOT NULL,
    day DATE NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('replied','edited_sharepic','copied_text','opened_editor','downloaded','posted_detected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, friend_id, day, kind),
    FOREIGN KEY (user_id, friend_id, day) REFERENCES friend_runs(user_id, friend_id, day) ON DELETE CASCADE
);
