-- Wiederkehrende Aufgaben im selben Chat fortsetzen (#6913). `continue_thread` ist
-- der Schalter (Standard aus: jeder Lauf legt wie bisher einen neuen Chat an),
-- `thread_id` der Chat, den der nächste Lauf fortsetzt. Wird der Chat endgültig
-- gelöscht, beginnt der nächste Lauf einen neuen.
ALTER TABLE recurring_tasks
  ADD COLUMN IF NOT EXISTS continue_thread BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_recurring_tasks_thread
  ON recurring_tasks (thread_id) WHERE thread_id IS NOT NULL;
