-- KI-Schnitt highlights mode: proposals of a long video live on the parent
-- project; each cut proposal is a normal child project. SET NULL: children
-- stay usable when the parent goes to the Papierkorb or is purged.
ALTER TABLE video_ai_projects
  ADD COLUMN IF NOT EXISTS parent_project_id uuid NULL REFERENCES video_ai_projects(id) ON DELETE SET NULL;

ALTER TABLE video_ai_projects
  ADD COLUMN IF NOT EXISTS highlights jsonb NULL;

CREATE INDEX IF NOT EXISTS idx_video_ai_projects_parent
  ON video_ai_projects (parent_project_id)
  WHERE deleted_at IS NULL;
