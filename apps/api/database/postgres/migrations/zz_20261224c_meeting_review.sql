-- Meetings prüfen: Stimmen einzeln, Stellen je Eintrag, Ton bis zum Übernehmen
-- (höchstens 7 Tage, services/meetings/meetingAudio.ts).
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS voices JSONB;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS voices_named BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS audio_until TIMESTAMPTZ;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- Notizen gibt es nicht mehr. Die Spalte bleibt, bis keine ältere API mehr läuft.
UPDATE meetings SET notes = NULL WHERE notes IS NOT NULL;

-- Ältere Meetings kennen nur Namen: jeder Name wird eine Stimme,
-- „Sprecher*in 2“ eine ohne Namen.
CREATE TEMP TABLE meeting_voice_backfill ON COMMIT DROP AS
SELECT id, speaker, 'speaker_' || (n - 1) AS voice, name, COALESCE(name, 'Stimme ' || n) AS label
  FROM (
    SELECT id, speaker, row_number() OVER (PARTITION BY id ORDER BY first) AS n,
           CASE WHEN speaker !~ '^Sprecher\*in( \d+)?$' THEN speaker END AS name
      FROM (
        SELECT m.id, s.value->>'speaker' AS speaker, min(s.ordinality) AS first
          FROM meetings m, jsonb_array_elements(m.transcript) WITH ORDINALITY s
         WHERE m.transcript IS NOT NULL AND m.voices IS NULL
         GROUP BY m.id, s.value->>'speaker'
      ) heard
  ) spoken;

UPDATE meetings m
   SET transcript = (
         SELECT jsonb_agg(s.value || jsonb_build_object('voice', v.voice, 'speaker', v.label)
                          ORDER BY s.ordinality)
           FROM jsonb_array_elements(m.transcript) WITH ORDINALITY s
           JOIN meeting_voice_backfill v ON v.id = m.id AND v.speaker = s.value->>'speaker'),
       transcript_text = (
         SELECT string_agg(v.label || ': ' || (s.value->>'text'), E'\n\n' ORDER BY s.ordinality)
           FROM jsonb_array_elements(m.transcript) WITH ORDINALITY s
           JOIN meeting_voice_backfill v ON v.id = m.id AND v.speaker = s.value->>'speaker'),
       voices = (
         SELECT jsonb_agg(jsonb_build_object('id', v.voice, 'name', v.name, 'isMe', false)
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
                    'voice', v.voice, 'person', COALESCE(v.label, t.value->>'person'))
                    ORDER BY t.ordinality), '[]')
             FROM jsonb_array_elements(m.analysis->'tasks') WITH ORDINALITY t
             LEFT JOIN meeting_voice_backfill v
               ON v.id = m.id AND v.speaker = t.value->>'person')) END
 WHERE m.id IN (SELECT id FROM meeting_voice_backfill);
