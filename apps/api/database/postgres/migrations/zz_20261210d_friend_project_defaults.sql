-- Grünerator Friends: Vorgaben eines Projekts für einen Friend.
-- Verknüpft eine Person ihren Friend mit einem Projekt (chat_threads.group_id des
-- Friend-Threads), gelten diese Werte, solange sie selbst keinen eigenen setzt.
-- Ändern dürfen sie nur Admins des Projekts (friendProject.ts).
--
-- posts_for      wofür im Projekt gepostet wird („Ratsfraktion Hennef")
-- account        Account des Projekts, nur als Hintergrund
-- landesverband  Kürzel der Social-Posts ('HE' …) oder 'none'
CREATE TABLE IF NOT EXISTS friend_project_defaults (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL,
    posts_for TEXT,
    account TEXT,
    landesverband TEXT,
    updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (group_id, friend_id)
);
