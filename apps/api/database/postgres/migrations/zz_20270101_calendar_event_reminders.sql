-- Erinnerungen je Person und Termin sowie wartende Meldungen an ein Projekt.
CREATE TABLE IF NOT EXISTS calendar_event_reminders (
    event_id  UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    lead      TEXT NOT NULL CHECK (lead IN ('10m', '30m', '1h', '1d')),
    -- Was beim Einstellen schon verstrichen war, wird nicht nachgeholt.
    set_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Der Beginn, an den schon erinnert wurde. Ein verschobener Termin hat einen anderen.
    sent_for  TIMESTAMPTZ,
    PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_calendar_event_reminders_user
    ON calendar_event_reminders (user_id);

-- Je Termin und Projekt höchstens eine. `known` ist der Stand, den die Mitglieder zuletzt
-- kannten, NULL für keinen; verglichen wird erst beim Verschicken.
CREATE TABLE IF NOT EXISTS calendar_event_notices (
    event_id  UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    group_id  UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    actor_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    known     JSONB,
    due_at    TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (event_id, group_id)
);
