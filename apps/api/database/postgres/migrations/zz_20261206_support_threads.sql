-- Support: threads between a person and the instance admins, one per problem.
-- Hard deleted with the profile (CASCADE), no Papierkorb. "Unbeantwortet" is an
-- open thread whose last_sender_role = 'user'; read state per side, one shared
-- state for all admins. A new message reopens a resolved thread.
CREATE TABLE IF NOT EXISTS support_threads (
    id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id            UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title              TEXT NOT NULL,
    status             TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    resolved_at        TIMESTAMPTZ NULL,
    last_message_at    TIMESTAMPTZ NULL,
    last_sender_role   TEXT NULL CHECK (last_sender_role IN ('user', 'admin')),
    user_last_read_at  TIMESTAMPTZ NULL,
    admin_last_read_at TIMESTAMPTZ NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_threads_user
    ON support_threads (user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_threads_status
    ON support_threads (status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    thread_id    UUID NOT NULL REFERENCES support_threads(id) ON DELETE CASCADE,
    sender_id    UUID NULL REFERENCES profiles(id) ON DELETE SET NULL,
    sender_role  TEXT NOT NULL CHECK (sender_role IN ('user', 'admin')),
    body         TEXT NOT NULL,
    page_context JSONB NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_thread_created
    ON support_messages (thread_id, created_at);

-- The optional page screenshot of a user message (JPEG, client-capped at 2000px).
CREATE TABLE IF NOT EXISTS support_attachments (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id  UUID NOT NULL REFERENCES support_messages(id) ON DELETE CASCADE,
    mime        TEXT NOT NULL,
    data        BYTEA NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_attachments_message
    ON support_attachments (message_id);
