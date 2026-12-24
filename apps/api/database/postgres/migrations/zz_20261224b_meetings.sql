-- Meetings: Archiv und Auftragsliste der Auswertung in einer Tabelle
-- (services/meetings/). Der Ton liegt nie hier, nur upload_id bis zum Transkript.
CREATE TABLE IF NOT EXISTS meetings (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    slug_suffix      VARCHAR(12) NOT NULL,
    recording_id     TEXT NOT NULL,
    title            TEXT NOT NULL,
    title_is_custom  BOOLEAN NOT NULL DEFAULT false,
    source           TEXT NOT NULL CHECK (source IN ('mac', 'browser', 'upload')),
    started_at       TIMESTAMPTZ NOT NULL,
    duration_seconds INTEGER,
    consent_at       TIMESTAMPTZ NOT NULL,
    notes            TEXT,
    status           TEXT NOT NULL DEFAULT 'transcribing'
                     CHECK (status IN ('transcribing', 'analyzing', 'ready', 'failed')),
    error_step       TEXT CHECK (error_step IN ('transcription', 'analysis')),
    error            TEXT,
    upload_id        TEXT,
    claim_at         TIMESTAMPTZ,
    attempts         INTEGER NOT NULL DEFAULT 0,
    transcript       JSONB,
    transcript_text  TEXT,
    analysis         JSONB,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at       TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_meetings_slug_suffix
    ON meetings (slug_suffix) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_meetings_recording
    ON meetings (user_id, recording_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_meetings_user_started
    ON meetings (user_id, started_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_meetings_pending
    ON meetings (created_at) WHERE status IN ('transcribing', 'analyzing');
CREATE INDEX IF NOT EXISTS idx_meetings_trashed
    ON meetings (deleted_at) WHERE deleted_at IS NOT NULL;

-- Eine Zeile je Person oder Projekt; Freigaben sind immer lesend.
CREATE TABLE IF NOT EXISTS meeting_shares (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_id UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id    UUID REFERENCES profiles(id) ON DELETE CASCADE,
    group_id   UUID REFERENCES groups(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((user_id IS NULL) <> (group_id IS NULL)),
    UNIQUE (meeting_id, user_id),
    UNIQUE (meeting_id, group_id)
);
CREATE INDEX IF NOT EXISTS idx_meeting_shares_user ON meeting_shares (user_id);
CREATE INDEX IF NOT EXISTS idx_meeting_shares_group ON meeting_shares (group_id);

-- id = exportId des Clients: ein wiederholter Aufruf schreibt nichts doppelt.
CREATE TABLE IF NOT EXISTS meeting_exports (
    id          UUID PRIMARY KEY,
    meeting_id  UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    board_id    UUID NOT NULL,
    board_title TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_meeting_exports_meeting
    ON meeting_exports (meeting_id, created_at DESC);

-- Ein Verlauf je Person und Meeting. Bewusst nicht in chat_threads: dort müsste
-- ihn jede Liste, Suche und jeder Rückgriff ausschließen.
CREATE TABLE IF NOT EXISTS meeting_chat_messages (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    meeting_id UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content    TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_meeting_chat_person
    ON meeting_chat_messages (meeting_id, user_id, id);
