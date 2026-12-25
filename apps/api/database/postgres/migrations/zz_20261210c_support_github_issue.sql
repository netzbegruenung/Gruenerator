-- GitHub-Issue, das ein Admin aus einem Support-Anliegen angelegt hat.
-- `github_issue_pending_at` reserviert den Thread während des GitHub-Aufrufs,
-- damit ein Doppelklick oder zwei Admins nicht zwei Issues anlegen; eine
-- Reservierung älter als eine Minute gilt als liegengeblieben und ist frei.
ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS github_issue_number INTEGER NULL;
ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS github_issue_url TEXT NULL;
ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS github_issue_pending_at TIMESTAMPTZ NULL;
