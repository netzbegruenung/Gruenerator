-- Terminumfragen (services/schedulePolls/). Tage und Uhrzeiten sind Ortszeit.
-- Offen, geschlossen oder festgelegt steht nirgends: es folgt aus closes_on und chosen_at.
CREATE TABLE IF NOT EXISTS schedule_polls (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    share_token TEXT NOT NULL,
    title       TEXT NOT NULL,
    description TEXT,
    location    TEXT,
    link_access TEXT NOT NULL DEFAULT 'account' CHECK (link_access IN ('account', 'public')),
    closes_on   DATE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_polls_share_token ON schedule_polls (share_token);
CREATE INDEX IF NOT EXISTS idx_schedule_polls_user
    ON schedule_polls (user_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_schedule_polls_trashed
    ON schedule_polls (deleted_at) WHERE deleted_at IS NOT NULL;

-- Ohne start_time gilt der Termin für den ganzen Tag.
CREATE TABLE IF NOT EXISTS schedule_poll_options (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id    UUID NOT NULL REFERENCES schedule_polls(id) ON DELETE CASCADE,
    day        DATE NOT NULL,
    start_time TIME,
    end_time   TIME,
    chosen_at  TIMESTAMPTZ,
    CHECK (end_time IS NULL OR (start_time IS NOT NULL AND end_time > start_time)),
    UNIQUE NULLS NOT DISTINCT (poll_id, day, start_time, end_time)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_poll_options_chosen
    ON schedule_poll_options (poll_id) WHERE chosen_at IS NOT NULL;

-- Eine Person mit Konto oder ein Gast. Vom Geheimnis des Gastes steht hier nur der Hash.
CREATE TABLE IF NOT EXISTS schedule_poll_answers (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id           UUID NOT NULL REFERENCES schedule_polls(id) ON DELETE CASCADE,
    user_id           UUID REFERENCES profiles(id) ON DELETE CASCADE,
    guest_name        TEXT,
    guest_secret_hash TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((user_id IS NULL) = (guest_name IS NOT NULL)),
    CHECK ((user_id IS NULL) = (guest_secret_hash IS NOT NULL)),
    UNIQUE (poll_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_schedule_poll_answers_user ON schedule_poll_answers (user_id);

-- Keine Zeile heißt: dieser Termin ist noch nicht beantwortet.
CREATE TABLE IF NOT EXISTS schedule_poll_votes (
    answer_id UUID NOT NULL REFERENCES schedule_poll_answers(id) ON DELETE CASCADE,
    option_id UUID NOT NULL REFERENCES schedule_poll_options(id) ON DELETE CASCADE,
    vote      TEXT NOT NULL CHECK (vote IN ('yes', 'maybe', 'no')),
    PRIMARY KEY (answer_id, option_id)
);
CREATE INDEX IF NOT EXISTS idx_schedule_poll_votes_option ON schedule_poll_votes (option_id);
