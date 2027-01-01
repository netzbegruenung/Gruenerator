-- Projekt-Gedächtnis (#5944): a memory bound to one project applies only in
-- the person's own chats of that project. NULL = applies everywhere.
-- Personal per project, never shared with the team. The rows fall with the
-- project (purge); leaving or being removed deletes them in code
-- (services/memory/memoryService.ts `removeForGroup`).
ALTER TABLE user_memories
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES groups(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_user_memories_user_group ON user_memories(user_id, group_id);
