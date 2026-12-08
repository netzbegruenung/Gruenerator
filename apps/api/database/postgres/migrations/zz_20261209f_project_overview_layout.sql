-- Aufbau der Projekt-Übersicht je Mitgliedschaft: NULL = 'karten', sonst 'zeitleiste'.
ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS overview_layout TEXT;
-- Der Reiter „Chats“ ist ausgeblendet, bis die Person ihn einschaltet; die
-- Übersicht führt die Chats über „Zuletzt“.
ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS show_chats_tab BOOLEAN NOT NULL DEFAULT FALSE;
