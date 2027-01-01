-- KI-Schnitt: Themen des Rohmaterials (services/videoAi/themes/).
-- {list: [{id, title, quote, seconds, clipIds, matchesBrief, unitIds}],
--  chosen: ['t1'] | null, paidBy?: Projekt-ID}
-- `chosen` = null: das Projekt ist `ready` ohne Version und wartet auf die Antwort.
-- NULL: nur ein Thema (oder ein Projekt von vor 12/2026).
ALTER TABLE video_ai_projects
  ADD COLUMN IF NOT EXISTS themes jsonb NULL;
