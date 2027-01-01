-- Fremde Kalender im Grünerator-Kalender (services/calendar/ics/). content_encrypted
-- ist bei 'link' die Adresse, bei 'file' der Dateiinhalt; beides ist geheim.
CREATE TABLE IF NOT EXISTS calendar_subscriptions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name              TEXT NOT NULL,
    kind              TEXT NOT NULL CHECK (kind IN ('link', 'file')),
    content_encrypted TEXT NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_calendar_subscriptions_user ON calendar_subscriptions (user_id);
