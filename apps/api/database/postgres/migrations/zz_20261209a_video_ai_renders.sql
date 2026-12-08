-- KI-Schnitt als fertiges Video: eine Zeile je Render einer Version. Die Tabelle
-- ist zugleich die Worker-Queue (FOR UPDATE SKIP LOCKED, wie video_ai_projects).
--
-- `video_share_token` / `cover_share_token`: interne shared_media-Freigaben des
--   fertigen MP4 und des Titelbilds (erst gesetzt, wenn `ready`).
-- `post_texts`: { instagram, tiktok, youtube_shorts, linkedin, bluesky, mastodon }
--   -> Text; NULL, solange nichts erzeugt ist.
-- Renders hängen am Projekt (ON DELETE CASCADE); ein eigener Papierkorb-Eintrag
-- ist nicht vorgesehen, `deleted_at` bleibt für den Soft-Delete-Leser-Wächter.
CREATE TABLE IF NOT EXISTS video_ai_renders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES video_ai_projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'rendering', 'ready', 'failed', 'cancelled')),
    error TEXT,
    video_share_token TEXT,
    cover_share_token TEXT,
    post_texts JSONB,
    claim_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_video_ai_renders_project_created
    ON video_ai_renders (project_id, created_at DESC) WHERE deleted_at IS NULL;

-- Ein laufender Auftrag je Projekt und Version: der zweite Klick bekommt den ersten.
CREATE UNIQUE INDEX IF NOT EXISTS uq_video_ai_renders_active
    ON video_ai_renders (project_id, version)
    WHERE deleted_at IS NULL AND status IN ('queued', 'rendering');

-- Worker-Queue.
CREATE INDEX IF NOT EXISTS idx_video_ai_renders_pending
    ON video_ai_renders (created_at)
    WHERE deleted_at IS NULL AND status IN ('queued', 'rendering');
