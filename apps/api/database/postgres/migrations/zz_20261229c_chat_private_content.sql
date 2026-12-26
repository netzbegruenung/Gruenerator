-- Chats that have read calendar or meeting content send Langfuse no content any
-- more (routes/chat/services/privateTurn.ts). The mark lives on the thread, so it
-- survives a deleted or regenerated answer, a crashed turn and a copy.
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS holds_private_content BOOLEAN NOT NULL DEFAULT FALSE;

-- The backfill must not move old chats to the top of the sidebar.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_chat_threads_updated_at') THEN
    ALTER TABLE chat_threads DISABLE TRIGGER update_chat_threads_updated_at;
  END IF;
END $$;

UPDATE chat_threads t SET holds_private_content = TRUE
 WHERE EXISTS (
   SELECT 1
     FROM chat_messages m,
          jsonb_array_elements(
            CASE WHEN jsonb_typeof(m.tool_results->'toolCalls') = 'array'
                 THEN m.tool_results->'toolCalls' ELSE '[]'::jsonb END
          ) tc
    WHERE m.thread_id = t.id AND m.role = 'assistant'
      AND tc->>'toolName' = 'terminumfrage_kalender_abgleichen'
 );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_chat_threads_updated_at') THEN
    ALTER TABLE chat_threads ENABLE TRIGGER update_chat_threads_updated_at;
  END IF;
END $$;
