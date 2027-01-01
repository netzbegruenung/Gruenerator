-- Abonnierbare Links auf den eigenen Kalender (services/calendar/ics/). group_id NULL ist
-- „Mein Kalender“. Gesucht wird über den Hash, angezeigt wird aus dem verschlüsselten Token.
CREATE TABLE IF NOT EXISTS calendar_feeds (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    group_id        UUID REFERENCES groups(id) ON DELETE CASCADE,
    sources         TEXT[] NOT NULL CHECK (sources <@ ARRAY['recording', 'poll', 'card']),
    token_hash      TEXT NOT NULL UNIQUE,
    token_encrypted TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (user_id, group_id)
);
