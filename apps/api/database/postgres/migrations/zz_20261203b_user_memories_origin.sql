-- Memory origin: two more values for `user_memories.source`.
--
-- `auto` = proposed by the automatic review of past chats, `import` = brought
-- in from another assistant. The wire keeps `source` two-valued (old clients
-- validate it) and carries the full value in the new `origin` field; the
-- column itself holds the origin.
ALTER TABLE user_memories DROP CONSTRAINT IF EXISTS user_memories_source_check;
ALTER TABLE user_memories ADD CONSTRAINT user_memories_source_check
  CHECK (source IN ('chat', 'manual', 'auto', 'import'));
