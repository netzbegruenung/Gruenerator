-- Temporärer Chat: a thread that is not listed, runs without memory, never
-- enters search or recall, and is hard-deleted 24 h after its last message
-- (services/cleanup/temporaryThreadSweeper.ts).
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS is_temporary BOOLEAN NOT NULL DEFAULT false;

-- Partial index for the sweeper: only the few temporary rows.
CREATE INDEX IF NOT EXISTS idx_chat_threads_temporary
  ON chat_threads (created_at)
  WHERE is_temporary = true;
