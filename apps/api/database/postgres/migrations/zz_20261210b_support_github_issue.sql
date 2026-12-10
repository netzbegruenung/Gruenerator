-- GitHub-Issue, das ein Admin aus einem Support-Anliegen angelegt hat.
-- `github_issue_pending` reserviert den Thread während des GitHub-Aufrufs,
-- damit ein Doppelklick oder zwei Admins nicht zwei Issues anlegen.
ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS github_issue_number INTEGER NULL;
ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS github_issue_url TEXT NULL;
ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS github_issue_pending BOOLEAN NOT NULL DEFAULT false;
