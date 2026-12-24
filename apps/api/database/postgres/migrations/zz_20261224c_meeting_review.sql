-- Meetings prüfen: Stimmen einzeln, Stellen je Eintrag, Ton bis zum Übernehmen
-- (höchstens 7 Tage, services/meetings/meetingAudio.ts).
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS voices JSONB;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS voices_named BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS audio_until TIMESTAMPTZ;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- Notizen gibt es nicht mehr. Die Spalte bleibt, bis keine ältere API mehr läuft.
UPDATE meetings SET notes = NULL WHERE notes IS NOT NULL;

-- Ältere Meetings kennen nur Namen: jeder Name wird eine Stimme.
CREATE TEMP TABLE meeting_voice_backfill ON COMMIT DROP AS
SELECT id, speaker, 'speaker_' || (row_number() OVER (PARTITION BY id ORDER BY first) - 1) AS voice
  FROM (
    SELECT m.id, s.value->>'speaker' AS speaker, min(s.ordinality) AS first
      FROM meetings m, jsonb_array_elements(m.transcript) WITH ORDINALITY s
     WHERE m.transcript IS NOT NULL AND m.voices IS NULL
     GROUP BY m.id, s.value->>'speaker'
  ) spoken;

UPDATE meetings m
   SET transcript = (
         SELECT jsonb_agg(s.value || jsonb_build_object('voice', v.voice) ORDER BY s.ordinality)
           FROM jsonb_array_elements(m.transcript) WITH ORDINALITY s
           JOIN meeting_voice_backfill v ON v.id = m.id AND v.speaker = s.value->>'speaker'),
       voices = (
         SELECT jsonb_agg(jsonb_build_object('id', v.voice, 'name', v.speaker, 'isMe', false)
                          ORDER BY length(v.voice), v.voice)
           FROM meeting_voice_backfill v WHERE v.id = m.id),
       analysis = CASE WHEN m.analysis IS NULL THEN NULL ELSE m.analysis || jsonb_build_object(
         'decisions', (
           SELECT COALESCE(jsonb_agg(d.value || jsonb_build_object(
                    'id', gen_random_uuid(), 'at', NULL) ORDER BY d.ordinality), '[]')
             FROM jsonb_array_elements(m.analysis->'decisions') WITH ORDINALITY d),
         'tasks', (
           SELECT COALESCE(jsonb_agg(t.value || jsonb_build_object(
                    'id', gen_random_uuid(), 'at', NULL, 'unsure', false,
                    'voice', (SELECT v.voice FROM meeting_voice_backfill v
                               WHERE v.id = m.id AND v.speaker = t.value->>'person'))
                    ORDER BY t.ordinality), '[]')
             FROM jsonb_array_elements(m.analysis->'tasks') WITH ORDINALITY t)) END
 WHERE m.id IN (SELECT id FROM meeting_voice_backfill);
