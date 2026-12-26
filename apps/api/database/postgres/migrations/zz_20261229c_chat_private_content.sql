-- Chats that have read calendar or meeting content send Langfuse no content any
-- more (routes/chat/services/privateTurn.ts). The mark lives on the thread, so it
-- survives a deleted or regenerated answer, a crashed turn and a copy.
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS holds_private_content BOOLEAN NOT NULL DEFAULT FALSE;
