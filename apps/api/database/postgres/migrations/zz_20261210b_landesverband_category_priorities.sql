-- Priorität je Kategorie (content_type) im Notebook eines Landesverbands.
-- Gesetzt von dessen Admins, wirksam für alle, die das LV-Notebook nutzen.
-- Nur 'high'/'low' werden gespeichert; „Normal" ist die fehlende Zeile.
CREATE TABLE IF NOT EXISTS landesverband_category_priorities (
  landesverband_id  TEXT NOT NULL REFERENCES landesverbaende(id) ON DELETE CASCADE,
  content_type      TEXT NOT NULL,
  priority          TEXT NOT NULL CHECK (priority IN ('high', 'low')),
  updated_by        UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (landesverband_id, content_type)
);
