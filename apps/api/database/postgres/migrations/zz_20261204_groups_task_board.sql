-- Aufgaben-Board eines Projekts: ein ins Projekt geteiltes Kanban-Board, dessen
-- offene Karten die Projektseite („Aufgaben") und die Projekt-Chats zeigen.
-- Fällt das Board weg (Purge), fällt auch die Verknüpfung.
ALTER TABLE groups ADD COLUMN IF NOT EXISTS task_board_id UUID
  REFERENCES collaborative_documents(id) ON DELETE SET NULL;
