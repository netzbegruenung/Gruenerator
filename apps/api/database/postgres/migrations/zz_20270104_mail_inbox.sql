-- Mail-Eingang: a person's forwarding addresses, confirmed senders, the mails
-- received there and their attachments.
CREATE TABLE IF NOT EXISTS mail_inbox_addresses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  -- Retired ones stay: a local part is never reassigned.
  local_part TEXT NOT NULL UNIQUE,
  retired_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_inbox_addresses_active
  ON mail_inbox_addresses (user_id) WHERE retired_at IS NULL;
-- The partial index above does not cover retired rows.
CREATE INDEX IF NOT EXISTS idx_mail_inbox_addresses_user
  ON mail_inbox_addresses (user_id);

CREATE TABLE IF NOT EXISTS mail_inbox_senders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  -- Lower-cased.
  email TEXT NOT NULL,
  token_hash TEXT,
  token_expires_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, email)
);
-- One person only can hold a confirmed address.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_inbox_senders_confirmed
  ON mail_inbox_senders (email) WHERE confirmed_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS mail_inbox_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  slug_suffix TEXT NOT NULL UNIQUE,
  -- Message-ID, else sha256 of the raw mail.
  message_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('accepted','rejected')),
  reject_reason TEXT,
  authentic BOOLEAN NOT NULL DEFAULT false,
  spam_suspect BOOLEAN NOT NULL DEFAULT false,
  from_address TEXT NOT NULL,
  -- Only this person's own address.
  to_address TEXT NOT NULL,
  subject TEXT,
  sent_at TIMESTAMPTZ,
  body_text TEXT NOT NULL DEFAULT '',
  -- <uuid>.eml, NULL when rejected.
  raw_file TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  UNIQUE (user_id, message_key)
);
CREATE INDEX IF NOT EXISTS idx_mail_inbox_messages_user
  ON mail_inbox_messages (user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_mail_inbox_messages_trashed
  ON mail_inbox_messages (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS mail_inbox_attachments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  message_id UUID NOT NULL REFERENCES mail_inbox_messages(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mail_inbox_attachments_message
  ON mail_inbox_attachments (message_id);
