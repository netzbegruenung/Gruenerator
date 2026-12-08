-- Wiederkehrende Aufgaben bekommen ein optionales Ende („jeden Tag bis Freitag").
-- NULL = läuft unbegrenzt wie bisher; bestehende Zeilen bleiben unberührt.
-- Nach dem letzten Lauf schaltet der Claim die Aufgabe ab (enabled = FALSE).
ALTER TABLE recurring_tasks ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ NULL;
