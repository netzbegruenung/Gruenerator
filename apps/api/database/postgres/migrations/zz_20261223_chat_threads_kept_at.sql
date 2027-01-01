-- „Chat behalten“ (#6910): when a „Temporärer Chat“ was turned into a regular
-- one. Messages up to this moment were written under the promise "ohne
-- Gedächtnis", so the memory readers only take what came after it
-- (chatHistorySource, memoryReviewStage). NULL = never was temporary.
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS kept_at TIMESTAMPTZ NULL;
