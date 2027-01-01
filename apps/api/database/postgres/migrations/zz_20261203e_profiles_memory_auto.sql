-- „Von selbst merken": opt-in switch for the automatic memory review
-- (services/memory/memoryReview.ts). Off by default; only the person's own
-- profile update writes it.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS memory_auto_enabled BOOLEAN NOT NULL DEFAULT FALSE;
