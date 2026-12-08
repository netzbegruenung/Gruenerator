-- Projektweite Zusammenarbeits-Einstellungen (nur Projekt-Admins ändern sie):
-- ob neue Chats im Projekt standardmäßig geteilt sind, wer Inhalte und Beiträge
-- teilen darf ('members' | 'admins'), ob geteilte Dokumente standardmäßig mit
-- Schreibrecht entstehen und ob der Austausch (Beiträge) eingeschaltet ist.
-- Die Standardwerte entsprechen dem bisherigen Verhalten.
ALTER TABLE groups ADD COLUMN IF NOT EXISTS chats_shared_default BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE groups ADD COLUMN IF NOT EXISTS share_policy TEXT NOT NULL DEFAULT 'members'
    CHECK (share_policy IN ('members', 'admins'));
ALTER TABLE groups ADD COLUMN IF NOT EXISTS share_write_default BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE groups ADD COLUMN IF NOT EXISTS austausch_enabled BOOLEAN NOT NULL DEFAULT TRUE;
