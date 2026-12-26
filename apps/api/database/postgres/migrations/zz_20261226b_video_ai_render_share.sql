-- „Teilen“ im KI-Schnitt: Texte und Titelbild lassen sich ändern, während das
-- Video noch entsteht.
--
-- `progress`: Prozent des geschriebenen Videos.
-- `edited_texts`: was die Person je Netzwerk geändert hat; gewinnt gegen
--   `post_texts` und wandert in den nächsten Render des Projekts mit.
-- `cover_unit`: Satz (`c1.s3`), aus dem das Titelbild stammt.
ALTER TABLE video_ai_renders
    ADD COLUMN IF NOT EXISTS progress SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS edited_texts JSONB,
    ADD COLUMN IF NOT EXISTS cover_unit TEXT;
