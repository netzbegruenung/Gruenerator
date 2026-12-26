-- Eigene Termine und Kalender (services/calendar/events/).
CREATE TABLE IF NOT EXISTS calendars (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    color      TEXT NOT NULL CHECK (color IN
                   ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_calendars_user ON calendars (user_id);

-- Ohne group_id und calendar_id liegt ein Termin in „Termine“. Mit Uhrzeit sind
-- starts_at/ends_at gesetzt, ganztägig first_day/last_day (beide eingeschlossen).
CREATE TABLE IF NOT EXISTS calendar_events (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    group_id    UUID REFERENCES groups(id) ON DELETE SET NULL,
    calendar_id UUID REFERENCES calendars(id) ON DELETE SET NULL,
    title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    location    TEXT CHECK (char_length(location) <= 300),
    description TEXT CHECK (char_length(description) <= 5000),
    starts_at   TIMESTAMPTZ,
    ends_at     TIMESTAMPTZ,
    first_day   DATE,
    last_day    DATE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    CONSTRAINT calendar_events_one_place CHECK (group_id IS NULL OR calendar_id IS NULL),
    CONSTRAINT calendar_events_one_time CHECK (
        (starts_at IS NOT NULL AND ends_at IS NOT NULL AND first_day IS NULL AND last_day IS NULL
            AND ends_at >= starts_at)
        OR (starts_at IS NULL AND ends_at IS NULL AND first_day IS NOT NULL AND last_day IS NOT NULL
            AND last_day >= first_day))
);
CREATE INDEX IF NOT EXISTS idx_calendar_events_user
    ON calendar_events (user_id, starts_at, first_day) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_group
    ON calendar_events (group_id, starts_at, first_day)
    WHERE deleted_at IS NULL AND group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_calendar
    ON calendar_events (calendar_id) WHERE calendar_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_trashed
    ON calendar_events (deleted_at) WHERE deleted_at IS NOT NULL;

-- Ein abonnierter oder heruntergeladener Kalender darf auch Termine enthalten.
ALTER TABLE calendar_feeds DROP CONSTRAINT IF EXISTS calendar_feeds_sources_check;
ALTER TABLE calendar_feeds ADD CONSTRAINT calendar_feeds_sources_check
    CHECK (sources <@ ARRAY['recording', 'poll', 'card', 'event']);
