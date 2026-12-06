-- Support-Chat: one conversation per person with the instance admins. Hard
-- deleted with the profile (CASCADE), no Papierkorb. "Unbeantwortet" is
-- last_sender_role = 'user'; read state per side, one shared state for all admins.
CREATE TABLE IF NOT EXISTS support_chats (
    id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id            UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
    last_message_at    TIMESTAMPTZ NULL,
    last_sender_role   TEXT NULL CHECK (last_sender_role IN ('user', 'admin')),
    user_last_read_at  TIMESTAMPTZ NULL,
    admin_last_read_at TIMESTAMPTZ NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_chats_last_message
    ON support_chats (last_message_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    chat_id      UUID NOT NULL REFERENCES support_chats(id) ON DELETE CASCADE,
    sender_id    UUID NULL REFERENCES profiles(id) ON DELETE SET NULL,
    sender_role  TEXT NOT NULL CHECK (sender_role IN ('user', 'admin')),
    body         TEXT NOT NULL,
    page_context JSONB NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_chat_created
    ON support_messages (chat_id, created_at);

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
