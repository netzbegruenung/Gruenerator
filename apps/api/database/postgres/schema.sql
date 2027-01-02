-- ════════════════════════════════════════════════════════════════════════════
-- GRÜNERATOR DATABASE SCHEMA FOR POSTGRESQL
-- Organized into logical sections for maintainability
-- ════════════════════════════════════════════════════════════════════════════


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 1: EXTENSIONS & UTILITY FUNCTIONS
-- PostgreSQL extensions and reusable functions
-- ════════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE OR REPLACE FUNCTION cleanup_recent_values()
RETURNS TRIGGER AS $$
BEGIN
    DELETE FROM user_recent_values
    WHERE user_id = NEW.user_id
    AND field_type = NEW.field_type
    AND id NOT IN (
        SELECT id FROM user_recent_values
        WHERE user_id = NEW.user_id AND field_type = NEW.field_type
        ORDER BY created_at DESC
        LIMIT 5
    );
    RETURN NEW;
END;
$$ language 'plpgsql';


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 2: CORE USER TABLES
-- Primary user authentication and profile data
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    first_name TEXT,
    last_name TEXT,
    display_name TEXT,
    avatar_url TEXT,
    deutschlandmodus BOOLEAN DEFAULT FALSE,
    is_admin BOOLEAN DEFAULT FALSE,
    profile_image INTEGER DEFAULT 1,
    avatar_robot_id INTEGER DEFAULT 1,
    avatar_image TEXT,
    keycloak_id TEXT,
    sherpa_id TEXT,
    username TEXT,
    last_login TIMESTAMPTZ,
    email TEXT,
    custom_prompt TEXT,
    beta_features JSONB DEFAULT '{}',
    presseabbinder TEXT,
    custom_antrag_gliederung TEXT,
    auth_source TEXT,
    -- Kein DEFAULT: NULL heißt „Land unbekannt", und die Oberfläche fragt dann
    -- nach, statt Deutschland zu unterstellen. Woher der Wert stammt, steht in
    -- locale_source — 'user' schützt eine selbst getroffene Wahl davor, beim
    -- nächsten Login vom IdP überschrieben zu werden.
    locale TEXT CHECK (locale IN ('de-DE', 'de-AT')),
    locale_source TEXT CHECK (locale_source IN ('idp', 'user')),
    groups_enabled BOOLEAN DEFAULT FALSE,
    groups BOOLEAN DEFAULT FALSE,
    custom_generators BOOLEAN DEFAULT FALSE,
    database_access BOOLEAN DEFAULT FALSE,
    collab BOOLEAN DEFAULT FALSE,
    notebook BOOLEAN DEFAULT FALSE,
    sharepic BOOLEAN DEFAULT FALSE,
    anweisungen BOOLEAN DEFAULT FALSE,
    chat_color TEXT,
    chat_background TEXT,
    content_management BOOLEAN DEFAULT FALSE,
    labor_enabled BOOLEAN DEFAULT FALSE,
    sites BOOLEAN DEFAULT FALSE,
    chat BOOLEAN DEFAULT FALSE,
    website BOOLEAN DEFAULT FALSE,
    ai_sharepic BOOLEAN DEFAULT FALSE,
    vorlagen BOOLEAN DEFAULT FALSE,
    video_editor BOOLEAN DEFAULT FALSE,
    scanner BOOLEAN DEFAULT FALSE,
    prompts BOOLEAN DEFAULT FALSE,
    interactive_antrag_enabled BOOLEAN DEFAULT TRUE,
    nextcloud_share_links JSONB DEFAULT '[]',
    wordpress_sites JSONB DEFAULT '[]',
    wordpress_enabled BOOLEAN DEFAULT FALSE,
    canva_connection JSONB DEFAULT NULL,
    document_mode TEXT DEFAULT 'manual',
    default_startpage TEXT NOT NULL DEFAULT 'chat' CHECK (default_startpage IN ('chat', 'arbeiten')),
    start_layout TEXT NOT NULL DEFAULT 'combined' CHECK (start_layout IN ('tabs', 'combined')),
    tts_voice_id TEXT,
    user_defaults JSONB DEFAULT '{}',
    docs BOOLEAN DEFAULT FALSE,
    boards BOOLEAN DEFAULT FALSE,
    bundestag_api_enabled BOOLEAN DEFAULT FALSE,
    memory_enabled BOOLEAN DEFAULT TRUE,
    proactive_briefing_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    scheduled_tasks_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    memory_auto_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    panda_enabled BOOLEAN,
    feedback_button TEXT NOT NULL DEFAULT 'text' CHECK (feedback_button IN ('text', 'icon', 'off')),
    reduce_motion BOOLEAN NOT NULL DEFAULT FALSE,
    reduce_transparency BOOLEAN NOT NULL DEFAULT FALSE,
    show_skip_link BOOLEAN NOT NULL DEFAULT TRUE,
    show_page_elements BOOLEAN NOT NULL DEFAULT FALSE
);

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS sites_enabled BOOLEAN DEFAULT TRUE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS scanner BOOLEAN DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS prompts BOOLEAN DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS docs BOOLEAN DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS boards BOOLEAN DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bundestag_api_enabled BOOLEAN DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS memory_enabled BOOLEAN DEFAULT TRUE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS proactive_briefing_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS scheduled_tasks_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS memory_auto_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS panda_enabled BOOLEAN;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS feedback_button TEXT NOT NULL DEFAULT 'text' CHECK (feedback_button IN ('text', 'icon', 'off'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS reduce_motion BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS reduce_transparency BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS show_skip_link BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS show_page_elements BOOLEAN NOT NULL DEFAULT FALSE;
-- Art. 9 Abs. 2 lit. a DSGVO: NULL = nicht erteilt bzw. widerrufen.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS ai_consent_at TIMESTAMPTZ;
-- Sharepics zur Qualitätskontrolle (zz_20261221b): NULL = noch nicht gefragt.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS sharepic_quality_consent BOOLEAN;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS sharepic_quality_consent_at TIMESTAMPTZ;

-- zz_20261117_parteitage.sql
CREATE TABLE IF NOT EXISTS system_media (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    storage_key TEXT NOT NULL UNIQUE,
    mime_type   TEXT NOT NULL,
    size_bytes  BIGINT NOT NULL,
    duration_s  NUMERIC NULL,
    width       INTEGER NULL,
    height      INTEGER NULL,
    sha256      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conventions (
    id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    key                  TEXT NOT NULL UNIQUE,
    slug_suffix          TEXT NOT NULL UNIQUE,
    slug_name            TEXT NOT NULL,
    title                TEXT NOT NULL,
    short_title          TEXT NOT NULL,
    organizer            TEXT NOT NULL,
    audience             TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('de-DE', 'de-AT', 'all')),
    starts_on            DATE NOT NULL,
    ends_on              DATE NOT NULL,
    location             TEXT NOT NULL,
    status               TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'hidden')),
    access_password_hash TEXT NULL,
    stats                JSONB NOT NULL DEFAULT '{}'::jsonb,
    stats_version        INTEGER NOT NULL DEFAULT 1,
    source_links         JSONB NOT NULL DEFAULT '[]'::jsonb,
    report_media_id      UUID NULL REFERENCES system_media(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at         TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_conventions_status ON conventions (status);

CREATE TABLE IF NOT EXISTS convention_speeches (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    convention_id   UUID NOT NULL REFERENCES conventions(id) ON DELETE CASCADE,
    speech_key      TEXT NOT NULL,
    slug_suffix     TEXT NOT NULL UNIQUE,
    day             DATE NOT NULL,
    day_label       TEXT NOT NULL,
    list_place      INTEGER NOT NULL,
    seat_type       TEXT NOT NULL CHECK (seat_type IN ('frauenplatz', 'offen')),
    first_name      TEXT NOT NULL,
    last_name       TEXT NOT NULL,
    kv              TEXT NOT NULL,
    area            TEXT NOT NULL CHECK (area IN ('kreisfreie_stadt', 'kreis', 'ohne')),
    contested       BOOLEAN NOT NULL,
    elected         BOOLEAN NULL,
    elected_place   INTEGER NULL,
    result_percent  NUMERIC NULL,
    delivered_by    TEXT NULL,
    topic           TEXT NOT NULL,
    duration_s      NUMERIC NOT NULL,
    word_count      INTEGER NOT NULL,
    transcript      TEXT NOT NULL,
    words           JSONB NOT NULL DEFAULT '[]'::jsonb,
    analysis        JSONB NOT NULL DEFAULT '{}'::jsonb,
    reel_media_id   UUID NOT NULL REFERENCES system_media(id) ON DELETE RESTRICT,
    poster_media_id UUID NOT NULL REFERENCES system_media(id) ON DELETE RESTRICT,
    poster_small_media_id UUID NULL REFERENCES system_media(id) ON DELETE RESTRICT,
    preview_media_id UUID NULL REFERENCES system_media(id) ON DELETE RESTRICT,
    moderation      TEXT NOT NULL DEFAULT 'ok' CHECK (moderation IN ('ok', 'hidden')),
    hidden_reason   TEXT NULL,
    UNIQUE (convention_id, speech_key)
);

CREATE INDEX IF NOT EXISTS idx_convention_speeches_place
    ON convention_speeches (convention_id, list_place);

CREATE TABLE IF NOT EXISTS convention_access (
    user_id       UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    convention_id UUID NOT NULL REFERENCES conventions(id) ON DELETE CASCADE,
    granted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, convention_id)
);

CREATE TABLE IF NOT EXISTS convention_deleted_speeches (
    convention_id UUID NOT NULL REFERENCES conventions(id) ON DELETE CASCADE,
    speech_key    TEXT NOT NULL,
    deleted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (convention_id, speech_key)
);


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 3: GROUPS & MEMBERSHIPS
-- Group management, memberships, and group-specific settings
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS groups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    description TEXT,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    join_token TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    group_type TEXT DEFAULT 'standard',
    settings JSONB DEFAULT '{}',
    wolke_share_links JSONB DEFAULT '[]',
    avatar_url TEXT,
    links JSONB DEFAULT '[]',
    slug_suffix TEXT,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    archived_at TIMESTAMPTZ,
    color TEXT,
    chats_shared_default BOOLEAN NOT NULL DEFAULT TRUE,
    share_policy TEXT NOT NULL DEFAULT 'members' CHECK (share_policy IN ('members', 'admins')),
    share_write_default BOOLEAN NOT NULL DEFAULT TRUE,
    austausch_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    default_widget_layout JSONB
);

-- Stable 6-char tail for Notion-style group URLs (`/gruppen/<name>-<suffix>`).
-- Assigned at creation, immutable on rename; partial unique so legacy rows
-- can sit NULL until the boot-time backfill fills them.
CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_slug_suffix ON groups(slug_suffix) WHERE slug_suffix IS NOT NULL;
-- At most one system group (all users are members, only instance admins share).
CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_single_system ON groups ((is_system)) WHERE is_system;

CREATE TABLE IF NOT EXISTS group_memberships (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    role TEXT DEFAULT 'member',
    joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN DEFAULT TRUE,
    notifications_muted BOOLEAN NOT NULL DEFAULT FALSE,
    email_notifications TEXT NOT NULL DEFAULT 'mentions' CHECK (email_notifications IN ('all', 'mentions', 'none')),
    last_seen_at TIMESTAMPTZ,
    hidden_sidebar_cards TEXT[] NOT NULL DEFAULT '{mitglieder,cloud,aufgaben,chats}',
    widget_order TEXT[] NOT NULL DEFAULT '{}',
    start_view TEXT,
    show_chats_tab BOOLEAN NOT NULL DEFAULT FALSE,
    main_widgets TEXT[] NOT NULL DEFAULT '{aktivitaet}',
    UNIQUE(group_id, user_id)
);

CREATE TABLE IF NOT EXISTS group_content_shares (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    shared_by_user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    content_type TEXT NOT NULL,
    content_id TEXT NOT NULL,
    permissions JSONB DEFAULT '{}',
    shared_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    note TEXT,
    pinned_at TIMESTAMPTZ,
    pinned_by UUID REFERENCES profiles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS group_share_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    share_id UUID NOT NULL REFERENCES group_content_shares(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    parent_id UUID REFERENCES group_share_comments(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS group_posts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    author_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    body TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    edited_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS group_post_files (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id UUID NOT NULL REFERENCES group_posts(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    stored_filename TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    position SMALLINT NOT NULL DEFAULT 0
);

-- Synchronisierte Ablagen als Projektwissen (#5945, experimentell); Kommentar in der Migration.
CREATE TABLE IF NOT EXISTS group_cloud_sources (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('wolke', 'google-drive')),
    share_link_id TEXT NOT NULL DEFAULT '',
    folder_path TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    include_subfolders BOOLEAN NOT NULL DEFAULT TRUE,
    picked_files JSONB NOT NULL DEFAULT '[]'::jsonb,
    synced_files JSONB NOT NULL DEFAULT '{}'::jsonb,
    file_count INTEGER NOT NULL DEFAULT 0,
    pending_count INTEGER NOT NULL DEFAULT 0,
    last_synced_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (group_id, user_id, provider, share_link_id, folder_path)
);

CREATE TABLE IF NOT EXISTS group_instructions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    custom_prompt TEXT DEFAULT '',
    instructions_enabled BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    welcome_message TEXT DEFAULT '',
    start_questions JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(group_id)
);



-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 4: DOCUMENTS & KNOWLEDGE BASE
-- User documents, knowledge entries, and political documents
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    filename TEXT,
    file_path TEXT,
    file_size BIGINT DEFAULT 0,
    page_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',
    ocr_text TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    ocr_method TEXT DEFAULT 'tesseract',
    source_url TEXT,
    document_type TEXT DEFAULT 'upload',
    metadata JSONB,
    markdown_content TEXT,
    group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    source_type TEXT DEFAULT 'manual',
    wolke_share_link_id TEXT,
    wolke_file_path TEXT,
    wolke_etag TEXT,
    vector_count INTEGER DEFAULT 0,
    last_synced_at TIMESTAMPTZ,
    group_wolke_share_id TEXT,
    processing_started_at TIMESTAMPTZ,
    processing_attempts INTEGER NOT NULL DEFAULT 0,
    file_hash TEXT
);

CREATE TABLE IF NOT EXISTS document_daily_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    version_date DATE NOT NULL,
    content_snapshot TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB
);

CREATE TABLE IF NOT EXISTS user_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    document_type TEXT DEFAULT 'text',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN DEFAULT TRUE,
    tags JSONB,
    metadata JSONB DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS user_document_metadata (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID REFERENCES user_documents(id) ON DELETE CASCADE,
    metadata_key TEXT NOT NULL,
    metadata_value TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_knowledge (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    knowledge_type TEXT DEFAULT 'general',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    tags JSONB,
    is_active BOOLEAN DEFAULT TRUE,
    embedding_id TEXT,
    embedding_hash TEXT,
    vector_indexed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS grundsatz_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    filename TEXT NOT NULL,
    file_path TEXT,
    file_size BIGINT NOT NULL,
    page_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',
    document_type TEXT NOT NULL,
    description TEXT,
    publication_date DATE,
    ocr_text TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 5: COLLABORATIVE EDITING
-- Y.js real-time collaboration, document sync, and folders
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS collaborative_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    content TEXT,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_edited_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    is_public BOOLEAN DEFAULT FALSE,
    permissions JSONB DEFAULT '{}'
);

ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS folder_id UUID;
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS document_subtype TEXT DEFAULT 'docs';
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS share_permission TEXT DEFAULT 'editor'
  CHECK (share_permission IN ('viewer', 'editor'));
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS share_mode TEXT DEFAULT 'private'
  CHECK (share_mode IN ('private', 'authenticated', 'public'));
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS last_edited_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS collaborative_documents_init (
    document_id UUID REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    init_data BYTEA,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(document_id)
);

CREATE TABLE IF NOT EXISTS collab_search_index (
    document_id UUID PRIMARY KEY REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    content_hash TEXT NOT NULL,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    checked_at TIMESTAMPTZ NOT NULL,
    indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS collaborative_document_folders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    parent_id UUID REFERENCES collaborative_document_folders(id) ON DELETE CASCADE,
    created_by UUID REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN DEFAULT FALSE
);

ALTER TABLE collaborative_documents
    ADD CONSTRAINT fk_folder
    FOREIGN KEY (folder_id) REFERENCES collaborative_document_folders(id)
    ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS yjs_document_updates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL,
    update_data BYTEA NOT NULL,
    client_id BIGINT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    version INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS yjs_document_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL,
    snapshot_data BYTEA NOT NULL,
    version INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(document_id, version)
);

ALTER TABLE yjs_document_snapshots ADD COLUMN IF NOT EXISTS label TEXT;
ALTER TABLE yjs_document_snapshots ADD COLUMN IF NOT EXISTS is_auto_save BOOLEAN DEFAULT TRUE;
ALTER TABLE yjs_document_snapshots ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES profiles(id) ON DELETE SET NULL;


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 6: NOTEBOOKS
-- Notebook collections, public access, and usage logging
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS notebook_collections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN DEFAULT TRUE,
    settings JSONB DEFAULT '{}',
    document_count INTEGER DEFAULT 0,
    last_used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notebook_collection_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    collection_id UUID REFERENCES notebook_collections(id) ON DELETE CASCADE,
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    added_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    added_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    UNIQUE(collection_id, document_id)
);

-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 7: GENERATORS & PROMPTS
-- Custom generators, custom prompts, and saved items
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS custom_generators (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    description TEXT,
    title TEXT,
    contact_email TEXT,
    prompt TEXT NOT NULL,
    form_schema JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN DEFAULT TRUE,
    usage_count INTEGER DEFAULT 0,
    settings JSONB DEFAULT '{}',
    UNIQUE(slug),
    UNIQUE(user_id, slug)
);

CREATE TABLE IF NOT EXISTS custom_generator_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    custom_generator_id UUID NOT NULL REFERENCES custom_generators(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(custom_generator_id, document_id)
);

CREATE TABLE IF NOT EXISTS saved_generators (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    generator_id UUID NOT NULL REFERENCES custom_generators(id) ON DELETE CASCADE,
    saved_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, generator_id)
);

CREATE TABLE IF NOT EXISTS custom_prompts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    prompt TEXT NOT NULL,
    description TEXT,
    is_public BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    usage_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    embedding_id TEXT,
    embedding_hash TEXT,
    vector_indexed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS saved_prompts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    prompt_id UUID NOT NULL REFERENCES custom_prompts(id) ON DELETE CASCADE,
    saved_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, prompt_id)
);

-- System prompts: Run `npx ts-node scripts/seedSystemPrompts.ts` to seed prompts into Postgres + Qdrant


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 8: TEMPLATES & LIKES
-- User templates and template likes/favorites
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS user_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    type TEXT DEFAULT 'template',
    title TEXT NOT NULL,
    description TEXT,
    template_type TEXT DEFAULT 'template',
    external_url TEXT,
    thumbnail_url TEXT,
    images JSONB DEFAULT '[]',
    categories JSONB DEFAULT '[]',
    tags JSONB DEFAULT '[]',
    content_data JSONB DEFAULT '{}',
    metadata JSONB DEFAULT '{}',
    is_private BOOLEAN DEFAULT TRUE,
    is_example BOOLEAN DEFAULT FALSE,
    status TEXT DEFAULT 'published',
    audience TEXT NOT NULL DEFAULT 'all',
    -- zz_20261019_marketplace_moderation.sql; user_agents and user_text_forms
    -- get the column (and user_text_forms its audience) there.
    moderation TEXT NOT NULL DEFAULT 'ok' CHECK (moderation IN ('ok', 'hidden', 'removed')),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    vector_indexed_at TIMESTAMPTZ,
    CONSTRAINT valid_template_status CHECK (status IN ('published', 'draft', 'archived', 'private', 'public', 'enabled', 'active', 'pending_review', 'rejected')),
    CONSTRAINT valid_template_audience CHECK (audience IN ('de-DE', 'de-AT', 'all'))
);

CREATE TABLE IF NOT EXISTS template_likes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    template_id TEXT NOT NULL,
    template_type TEXT NOT NULL DEFAULT 'system',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, template_id)
);


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 9: MEDIA & SHARING
-- Unified media sharing and sharepics
-- ════════════════════════════════════════════════════════════════════════════

-- (user_sharepics and user_uploads lived here. Dropped in
-- migrations/zz_20261008b_drop_dead_user_sharepics.sql and
-- migrations/zz_20260828_drop_dead_user_uploads.sql — neither ever had a
-- writer; sharepics and uploads go to shared_media. See #3007 and #2982.)


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 10: FEATURE TABLES
-- Feature-specific tables: sites, subtitler, antraege, etc.
-- ════════════════════════════════════════════════════════════════════════════

-- Web-Visitenkarte (user sites)
CREATE TABLE IF NOT EXISTS user_sites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    subdomain TEXT NOT NULL,
    is_published BOOLEAN DEFAULT FALSE,
    site_title TEXT NOT NULL,
    tagline TEXT,
    contact_email TEXT,
    contact_phone TEXT,
    contact_website TEXT,
    social_links JSONB DEFAULT '{}',
    theme TEXT DEFAULT 'gruene',
    accent_color TEXT DEFAULT '#46962b',
    profile_image TEXT,
    background_image TEXT,
    sections JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_published TIMESTAMPTZ,
    visit_count INTEGER DEFAULT 0,
    meta_description TEXT,
    meta_keywords TEXT[]
);

-- Subtitler projects
CREATE TABLE IF NOT EXISTS subtitler_projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    status TEXT DEFAULT 'saved' CHECK (status IN ('draft', 'saved', 'exported')),
    video_path TEXT NOT NULL,
    video_filename TEXT NOT NULL,
    video_size BIGINT NOT NULL,
    video_metadata JSONB DEFAULT '{}',
    thumbnail_path TEXT,
    subtitled_video_path TEXT,
    subtitles TEXT,
    style_preference TEXT DEFAULT 'standard',
    height_preference TEXT DEFAULT 'standard',
    mode_preference TEXT DEFAULT 'manual',
    style_settings JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_edited_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    export_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS subtitler_shared_videos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID REFERENCES subtitler_projects(id) ON DELETE SET NULL,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    share_token VARCHAR(32) UNIQUE NOT NULL,
    video_path TEXT,
    video_filename TEXT,
    title TEXT,
    thumbnail_path TEXT,
    duration DECIMAL,
    expires_at TIMESTAMPTZ NOT NULL,
    download_count INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'ready' CHECK (status IN ('rendering', 'ready', 'failed')),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subtitler_share_downloads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shared_video_id UUID REFERENCES subtitler_shared_videos(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    downloaded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    ip_address TEXT
);

-- Unified media sharing system
CREATE TABLE IF NOT EXISTS shared_media (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    share_token VARCHAR(32) UNIQUE NOT NULL,
    media_type VARCHAR(10) NOT NULL CHECK (media_type IN ('video', 'image', 'transfer', 'audio')),
    title TEXT,
    file_path TEXT,
    file_name TEXT,
    thumbnail_path TEXT,
    file_size BIGINT,
    mime_type TEXT,
    duration DECIMAL,
    project_id UUID REFERENCES subtitler_projects(id) ON DELETE SET NULL,
    image_type TEXT,
    image_metadata JSONB DEFAULT '{}',
    status VARCHAR(20) DEFAULT 'ready' CHECK (status IN ('processing', 'ready', 'failed', 'draft')),
    download_count INTEGER DEFAULT 0,
    view_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS is_library_item BOOLEAN DEFAULT TRUE;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS alt_text TEXT;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS upload_source TEXT DEFAULT 'upload';
-- When a Studio gallery item first took this upload. Never cleared: a purged
-- once-public asset leaves its file for other people's designs, and only this
-- stamp keeps the unclaimed-upload sweep away from it (#4555). Repeated in
-- migrations/zz_20261104_shared_media_claimed_at.sql for existing databases.
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
-- Which product made this image — the Studio gallery splits Sharepics from
-- KI-Bilder on it. Server-set, unlike the client-supplied `image_type`.
-- NOT NULL on purpose: a NULL would be indistinguishable from "backend too old
-- to have the column", which is how the read side decides to fall back.
-- The same definition is repeated in
-- migrations/20260727_shared_media_content_origin.sql for databases that already
-- have the table — this line only reaches a freshly created one.
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS content_origin TEXT NOT NULL DEFAULT 'unknown'
    CHECK (content_origin IN ('ki', 'sharepic', 'upload', 'unknown'));
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS original_filename TEXT;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS is_template BOOLEAN DEFAULT FALSE;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS template_visibility TEXT DEFAULT 'private'
    CHECK (template_visibility IN ('private', 'unlisted', 'public'));
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS template_use_count INTEGER DEFAULT 0;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS template_creator_name TEXT;
-- Retired: the shared_media template flow was removed in favour of
-- user_templates + a frozen snapshot canvas. Columns kept (F0) so the rows that
-- recorded a publish are not destroyed. ON DELETE SET NULL, not the original
-- NO ACTION: without it, deleting a share another row points at 500s.
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS original_template_id UUID
    REFERENCES shared_media(id) ON DELETE SET NULL;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS wolke_share_link_id TEXT;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS wolke_file_path TEXT;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS transfer_files JSONB DEFAULT '[]';
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS transfer_message TEXT;

CREATE INDEX IF NOT EXISTS idx_shared_media_expires
  ON shared_media(expires_at) WHERE media_type = 'transfer' AND expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS shared_media_downloads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shared_media_id UUID REFERENCES shared_media(id) ON DELETE CASCADE,
    downloader_email TEXT,
    downloaded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    ip_address TEXT
);

-- Antraege (proposals/applications)
CREATE TABLE IF NOT EXISTS antraege (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT,
    status TEXT DEFAULT 'draft',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB DEFAULT '{}'
);

-- User recent form values
CREATE TABLE IF NOT EXISTS user_recent_values (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    field_type TEXT NOT NULL,
    field_value TEXT NOT NULL,
    form_name TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, field_type, field_value)
);


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 11: SYSTEM TABLES
-- Key-value storage, sync tracking, usage stats, generation logs
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS database (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    table_name TEXT NOT NULL,
    record_key TEXT NOT NULL,
    record_value JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT TRUE,
    tags JSONB,
    category TEXT,
    subcategory TEXT,
    priority INTEGER DEFAULT 0,
    expires_at TIMESTAMPTZ,
    access_count INTEGER DEFAULT 0,
    last_accessed_at TIMESTAMPTZ,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    data_type TEXT DEFAULT 'json',
    version INTEGER DEFAULT 1,
    UNIQUE(table_name, record_key, user_id)
);

CREATE TABLE IF NOT EXISTS wolke_sync_status (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    share_link_id TEXT NOT NULL,
    folder_path TEXT NOT NULL,
    last_sync_at TIMESTAMPTZ,
    files_processed INTEGER DEFAULT 0,
    files_failed INTEGER DEFAULT 0,
    auto_sync_enabled BOOLEAN DEFAULT FALSE,
    sync_status TEXT DEFAULT 'idle',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    context_type TEXT DEFAULT 'personal',
    context_id UUID,
    synced_by_user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    UNIQUE(user_id, share_link_id, folder_path)
);

CREATE TABLE IF NOT EXISTS route_usage_stats (
    id SERIAL PRIMARY KEY,
    route_pattern TEXT NOT NULL,
    method TEXT NOT NULL,
    request_count BIGINT DEFAULT 0,
    last_accessed TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(route_pattern, method)
);

CREATE TABLE IF NOT EXISTS generation_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    generation_type TEXT NOT NULL,
    platform TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    tokens_used INTEGER,
    success BOOLEAN DEFAULT TRUE
);


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 12: INDEXES
-- All indexes grouped by domain for maintainability
-- ════════════════════════════════════════════════════════════════════════════

-- Profiles indexes
CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_keycloak_id ON profiles(keycloak_id);
CREATE INDEX IF NOT EXISTS idx_profiles_sherpa_id ON profiles(sherpa_id) WHERE sherpa_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_locale ON profiles(locale);
CREATE INDEX IF NOT EXISTS idx_profiles_beta_features ON profiles USING GIN (beta_features);

-- Groups indexes
CREATE INDEX IF NOT EXISTS idx_groups_created_by ON groups(created_by);
CREATE INDEX IF NOT EXISTS idx_groups_join_token ON groups(join_token) WHERE join_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_group_memberships_user_id ON group_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_group_memberships_group_id ON group_memberships(group_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_content_shares_target ON group_content_shares(group_id, content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_group_content_shares_content ON group_content_shares(content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_group_content_shares_shared_by ON group_content_shares(shared_by_user_id);
CREATE INDEX IF NOT EXISTS idx_group_content_shares_pinned ON group_content_shares(group_id, pinned_at) WHERE pinned_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_group_share_comments_share ON group_share_comments(share_id, created_at);
CREATE INDEX IF NOT EXISTS idx_group_share_comments_parent ON group_share_comments(parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_group_posts_group ON group_posts(group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_group_post_files_post ON group_post_files(post_id, position);
CREATE INDEX IF NOT EXISTS idx_group_instructions_group_id ON group_instructions(group_id);
CREATE INDEX IF NOT EXISTS idx_group_cloud_sources_group ON group_cloud_sources(group_id);
CREATE INDEX IF NOT EXISTS idx_group_instructions_is_active ON group_instructions(is_active);
CREATE INDEX IF NOT EXISTS idx_group_instructions_group_active ON group_instructions(group_id, is_active);

-- Documents indexes
CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at);
CREATE INDEX IF NOT EXISTS idx_documents_group_id ON documents(group_id);
CREATE INDEX IF NOT EXISTS idx_documents_user_source ON documents(user_id, source_type);
CREATE INDEX IF NOT EXISTS idx_documents_user_status ON documents(user_id, status);
CREATE INDEX IF NOT EXISTS idx_documents_wolke_sync ON documents(user_id, wolke_share_link_id, last_synced_at);
CREATE INDEX IF NOT EXISTS idx_documents_metadata ON documents USING GIN (metadata);

-- User documents indexes
CREATE INDEX IF NOT EXISTS idx_user_documents_user_id ON user_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_user_documents_tags ON user_documents USING GIN (tags);

-- User knowledge indexes
CREATE INDEX IF NOT EXISTS idx_user_knowledge_user_id ON user_knowledge(user_id);
CREATE INDEX IF NOT EXISTS idx_user_knowledge_user_active ON user_knowledge(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_user_knowledge_embedding ON user_knowledge(embedding_id) WHERE embedding_id IS NOT NULL;

-- Collaborative documents indexes
CREATE INDEX IF NOT EXISTS idx_collaborative_documents_created_by ON collaborative_documents(created_by);
CREATE INDEX IF NOT EXISTS idx_collaborative_documents_folder ON collaborative_documents(folder_id);
CREATE INDEX IF NOT EXISTS idx_collaborative_documents_deleted ON collaborative_documents(is_deleted);
CREATE INDEX IF NOT EXISTS idx_collaborative_documents_subtype ON collaborative_documents(document_subtype);
CREATE INDEX IF NOT EXISTS idx_collaborative_document_folders_parent ON collaborative_document_folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_collaborative_document_folders_created_by ON collaborative_document_folders(created_by);

-- Y.js indexes
-- One full-state row per document (writers UPSERT); see migration yjs_document_updates_one_row_per_doc.sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_yjs_document_updates_document_id ON yjs_document_updates(document_id);
CREATE INDEX IF NOT EXISTS idx_yjs_document_updates_created_at ON yjs_document_updates(created_at);

-- Notebook indexes
CREATE INDEX IF NOT EXISTS idx_notebook_collections_user_id ON notebook_collections(user_id);
CREATE INDEX IF NOT EXISTS idx_notebook_collection_documents_collection_id ON notebook_collection_documents(collection_id);

-- Custom generators indexes
CREATE INDEX IF NOT EXISTS idx_custom_generators_user_id ON custom_generators(user_id);
CREATE INDEX IF NOT EXISTS idx_custom_generators_slug ON custom_generators(slug);
CREATE INDEX IF NOT EXISTS idx_custom_generators_user_slug ON custom_generators(user_id, slug);
CREATE INDEX IF NOT EXISTS idx_custom_generators_form_schema ON custom_generators USING GIN (form_schema);
CREATE INDEX IF NOT EXISTS idx_custom_generators_settings ON custom_generators USING GIN (settings);
CREATE INDEX IF NOT EXISTS idx_custom_generator_documents_generator_id ON custom_generator_documents(custom_generator_id);
CREATE INDEX IF NOT EXISTS idx_custom_generator_documents_document_id ON custom_generator_documents(document_id);
CREATE INDEX IF NOT EXISTS idx_custom_generator_documents_created_at ON custom_generator_documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_generators_user_id ON saved_generators(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_generators_generator_id ON saved_generators(generator_id);

-- Custom prompts indexes
CREATE INDEX IF NOT EXISTS idx_custom_prompts_user_id ON custom_prompts(user_id);
CREATE INDEX IF NOT EXISTS idx_custom_prompts_slug ON custom_prompts(slug);
CREATE INDEX IF NOT EXISTS idx_custom_prompts_user_slug ON custom_prompts(user_id, slug);
CREATE INDEX IF NOT EXISTS idx_custom_prompts_public ON custom_prompts(is_public) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_custom_prompts_embedding ON custom_prompts(embedding_id) WHERE embedding_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_saved_prompts_user_id ON saved_prompts(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_prompts_prompt_id ON saved_prompts(prompt_id);

-- Templates indexes
CREATE INDEX IF NOT EXISTS idx_user_templates_user_id ON user_templates(user_id);
CREATE INDEX IF NOT EXISTS idx_user_templates_type ON user_templates(type);
CREATE INDEX IF NOT EXISTS idx_user_templates_is_example ON user_templates(is_example);
CREATE INDEX IF NOT EXISTS idx_user_templates_status ON user_templates(status);
CREATE INDEX IF NOT EXISTS idx_user_templates_audience ON user_templates(audience);
CREATE INDEX IF NOT EXISTS idx_user_templates_user_example ON user_templates(user_id, is_example);
CREATE INDEX IF NOT EXISTS idx_user_templates_metadata ON user_templates USING GIN (metadata);
CREATE INDEX IF NOT EXISTS idx_user_templates_tags ON user_templates USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_user_templates_categories ON user_templates USING GIN (categories);
CREATE INDEX IF NOT EXISTS idx_template_likes_user_id ON template_likes(user_id);
CREATE INDEX IF NOT EXISTS idx_template_likes_template_id ON template_likes(template_id);
CREATE INDEX IF NOT EXISTS idx_template_likes_popularity ON template_likes(template_id, created_at);

-- Media indexes
CREATE INDEX IF NOT EXISTS idx_shared_media_token ON shared_media(share_token);
CREATE INDEX IF NOT EXISTS idx_shared_media_user ON shared_media(user_id);
CREATE INDEX IF NOT EXISTS idx_shared_media_user_type ON shared_media(user_id, media_type);
CREATE INDEX IF NOT EXISTS idx_shared_media_user_created ON shared_media(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shared_media_library ON shared_media(user_id, is_library_item, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shared_media_templates
    ON shared_media(is_template, template_visibility, created_at DESC)
    WHERE is_template = TRUE;
CREATE INDEX IF NOT EXISTS idx_shared_media_public_templates
    ON shared_media(is_template, template_visibility, image_type, created_at DESC)
    WHERE is_template = TRUE AND template_visibility = 'public';
-- Feeds the orphan reaper in uploadsCleanupService (#2989): partial, so it only
-- ever holds the rows stuck in a non-user-visible status.
CREATE INDEX IF NOT EXISTS idx_shared_media_orphan_status ON shared_media(created_at) WHERE status IN ('processing', 'failed');
CREATE INDEX IF NOT EXISTS idx_shared_media_downloads_media ON shared_media_downloads(shared_media_id);

-- Feature tables indexes
CREATE INDEX IF NOT EXISTS idx_user_sites_user_id ON user_sites(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sites_subdomain ON user_sites(subdomain);
CREATE INDEX IF NOT EXISTS idx_user_sites_published ON user_sites(is_published);
CREATE INDEX IF NOT EXISTS idx_subtitler_projects_user_id ON subtitler_projects(user_id);
CREATE INDEX IF NOT EXISTS idx_subtitler_projects_user_edited ON subtitler_projects(user_id, last_edited_at DESC);
CREATE INDEX IF NOT EXISTS idx_subtitler_projects_status ON subtitler_projects(status);
CREATE INDEX IF NOT EXISTS idx_subtitler_shared_videos_token ON subtitler_shared_videos(share_token);
CREATE INDEX IF NOT EXISTS idx_subtitler_shared_videos_user ON subtitler_shared_videos(user_id);
CREATE INDEX IF NOT EXISTS idx_subtitler_shared_videos_expires ON subtitler_shared_videos(expires_at);
CREATE INDEX IF NOT EXISTS idx_subtitler_share_downloads_video ON subtitler_share_downloads(shared_video_id);
CREATE INDEX IF NOT EXISTS idx_antraege_user_id ON antraege(user_id);
CREATE INDEX IF NOT EXISTS idx_antraege_status ON antraege(status);
CREATE INDEX IF NOT EXISTS idx_antraege_created_at ON antraege(created_at);
CREATE INDEX IF NOT EXISTS idx_user_recent_values_user_field ON user_recent_values(user_id, field_type);
CREATE INDEX IF NOT EXISTS idx_user_recent_values_created_at ON user_recent_values(created_at);

-- System tables indexes
CREATE INDEX IF NOT EXISTS idx_database_table_key ON database(table_name, record_key);
CREATE INDEX IF NOT EXISTS idx_database_user_id ON database(user_id);
CREATE INDEX IF NOT EXISTS idx_wolke_sync_user ON wolke_sync_status(user_id);
CREATE INDEX IF NOT EXISTS idx_wolke_sync_status ON wolke_sync_status(user_id, sync_status);
CREATE INDEX IF NOT EXISTS idx_wolke_sync_context ON wolke_sync_status(context_type, context_id);
CREATE INDEX IF NOT EXISTS idx_wolke_sync_context_status ON wolke_sync_status(context_type, context_id, sync_status);
CREATE INDEX IF NOT EXISTS idx_route_usage_count ON route_usage_stats(request_count DESC);
CREATE INDEX IF NOT EXISTS idx_route_usage_pattern ON route_usage_stats(route_pattern);
CREATE INDEX IF NOT EXISTS idx_route_usage_last_accessed ON route_usage_stats(last_accessed DESC);
CREATE INDEX IF NOT EXISTS idx_generation_logs_type ON generation_logs(generation_type);
CREATE INDEX IF NOT EXISTS idx_generation_logs_created ON generation_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_generation_logs_user ON generation_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_generation_logs_type_created ON generation_logs(generation_type, created_at);


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 13: TRIGGERS
-- All triggers for automatic timestamp updates and cleanup
-- ════════════════════════════════════════════════════════════════════════════

-- Core tables triggers
CREATE TRIGGER update_profiles_updated_at
    BEFORE UPDATE ON profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Groups triggers
CREATE TRIGGER update_groups_updated_at
    BEFORE UPDATE ON groups
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_group_instructions_updated_at
    BEFORE UPDATE ON group_instructions
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();


-- Documents triggers
CREATE TRIGGER update_documents_updated_at
    BEFORE UPDATE ON documents
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_documents_updated_at
    BEFORE UPDATE ON user_documents
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_knowledge_updated_at
    BEFORE UPDATE ON user_knowledge
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_grundsatz_documents_updated_at
    BEFORE UPDATE ON grundsatz_documents
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Collaborative editing triggers
CREATE TRIGGER update_collaborative_documents_updated_at
    BEFORE UPDATE ON collaborative_documents
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_collaborative_document_folders_updated_at
    BEFORE UPDATE ON collaborative_document_folders
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Notebooks triggers
CREATE TRIGGER update_notebook_collections_updated_at
    BEFORE UPDATE ON notebook_collections
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Generators triggers
CREATE TRIGGER update_custom_generators_updated_at
    BEFORE UPDATE ON custom_generators
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_custom_prompts_updated_at
    BEFORE UPDATE ON custom_prompts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Templates triggers
CREATE TRIGGER update_user_templates_updated_at
    BEFORE UPDATE ON user_templates
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Feature tables triggers
CREATE TRIGGER update_user_sites_updated_at
    BEFORE UPDATE ON user_sites
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_subtitler_projects_updated_at
    BEFORE UPDATE ON subtitler_projects
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_antraege_updated_at
    BEFORE UPDATE ON antraege
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER cleanup_recent_values_trigger
    AFTER INSERT ON user_recent_values
    FOR EACH ROW
    EXECUTE FUNCTION cleanup_recent_values();

-- System tables triggers
CREATE TRIGGER update_database_updated_at
    BEFORE UPDATE ON database
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_wolke_sync_status_updated_at
    BEFORE UPDATE ON wolke_sync_status
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION 14: CHAT SERVICE TABLES
-- Chat threads and messages for the AI chat service
-- ════════════════════════════════════════════════════════════════════════════

-- Chat threads for conversation sessions
CREATE TABLE IF NOT EXISTS chat_threads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    agent_id VARCHAR(100) NOT NULL DEFAULT 'gruenerator-universal',
    title VARCHAR(255),
    status VARCHAR(20) DEFAULT 'regular',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    -- Collaborative sharing (mirrors collaborative_documents pattern)
    permissions JSONB DEFAULT '{}',
    is_public BOOLEAN DEFAULT false,
    -- Auto-compaction fields for managing long conversations
    compaction_summary TEXT,
    compacted_up_to_message_id UUID,
    compaction_updated_at TIMESTAMPTZ
);

-- Add compaction columns if they don't exist (for existing installations)
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS compaction_summary TEXT;
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS compacted_up_to_message_id UUID;
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS compaction_updated_at TIMESTAMPTZ;

-- Add status column for archive support
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'regular';

-- Thread type: 'chat' (default) or 'search' (Perplexity-style search sessions)
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS thread_type VARCHAR(20) DEFAULT 'chat';

-- Custom chat: per-thread system prompt override and tool configuration
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS custom_system_prompt TEXT DEFAULT NULL;
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS custom_enabled_tools JSONB DEFAULT NULL;
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS role_ref JSONB DEFAULT NULL;
-- Cloud files picked in the thread (refs only, re-read every turn)
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS cloud_file_refs JSONB;
-- Notebook documents handed from the reader (refs only, re-authorized every turn)
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS notebook_source_refs JSONB;
-- @doc / saved-text / @link picks (refs only, re-read every turn)
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS mention_refs JSONB;
-- Read calendar or meeting content once: tracing gets no content any more
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS holds_private_content BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS notebook_collection_id VARCHAR(255);
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS notebook_collection_ids JSONB;
CREATE INDEX IF NOT EXISTS idx_chat_threads_type ON chat_threads(user_id, thread_type, updated_at DESC);

-- Thread-pinned refs of team-chat members other than the owner (#5675)
CREATE TABLE IF NOT EXISTS chat_thread_member_refs (
    thread_id UUID NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    cloud_file_refs JSONB,
    notebook_source_refs JSONB,
    mention_refs JSONB,
    last_mcp_server_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_threads_notebook_collection ON chat_threads(notebook_collection_id) WHERE notebook_collection_id IS NOT NULL;

-- Spaces: a thread's home Space (a group). See migration add_chat_threads_group_id.sql.
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS group_id UUID;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_name = 'fk_chat_threads_group'
    ) THEN
        ALTER TABLE chat_threads
            ADD CONSTRAINT fk_chat_threads_group
            FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE SET NULL;
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_chat_threads_group_id ON chat_threads(group_id) WHERE group_id IS NOT NULL;

-- Chat messages within threads
CREATE TABLE IF NOT EXISTS chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id UUID REFERENCES chat_threads(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    content TEXT,
    tool_calls JSONB,
    tool_results JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'complete',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Chat indexes
CREATE INDEX IF NOT EXISTS idx_chat_threads_user_id ON chat_threads(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_threads_updated_at ON chat_threads(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_threads_user_updated ON chat_threads(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_threads_compaction ON chat_threads(id) WHERE compaction_summary IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_threads_status ON chat_threads(user_id, status);
CREATE INDEX IF NOT EXISTS idx_chat_threads_permissions ON chat_threads USING gin (permissions);
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_id ON chat_messages(thread_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON chat_messages(created_at);
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_created ON chat_messages(thread_id, created_at);
-- Feedback endpoint: resolve a Langfuse trace id back to the turn that produced it.
CREATE INDEX IF NOT EXISTS idx_chat_messages_trace_id ON chat_messages ((tool_results ->> 'traceId')) WHERE tool_results ->> 'traceId' IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_messages_sharepic ON chat_messages (thread_id) WHERE tool_results @> '{"toolCalls":[{"toolName":"sharepic","result":{"variants":[{}]}}]}' OR tool_results @> '{"toolCalls":[{"toolName":"edit_sharepic","result":{"variants":[{}]}}]}';

-- Foreign key for chat_threads.compacted_up_to_message_id.
-- MUST stay after CREATE TABLE chat_messages: the referenced table has to
-- exist when the constraint is added. Standing earlier in the file, this
-- block aborted with `relation "chat_messages" does not exist` and — because
-- schema.sql is loaded as one statement — took the whole schema load with it.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_name = 'fk_chat_threads_compacted_message'
    ) THEN
        ALTER TABLE chat_threads
            ADD CONSTRAINT fk_chat_threads_compacted_message
            FOREIGN KEY (compacted_up_to_message_id) REFERENCES chat_messages(id)
            ON DELETE SET NULL;
    END IF;
END $$;

-- Chat thread attachments for persistent document context across messages
CREATE TABLE IF NOT EXISTS chat_thread_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id UUID REFERENCES chat_threads(id) ON DELETE CASCADE,
    message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,

    -- Metadata
    name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL,
    is_image BOOLEAN DEFAULT FALSE,
    page_count INTEGER,           -- From OCR extraction (PDFs only) — display metadata for attachment chips

    -- Extracted content
    extracted_text TEXT,          -- Full OCR text (for re-processing)
    summary TEXT,                 -- LLM summary (~200-400 tokens)
    file_data TEXT,               -- Raw bytes (base64): tabular files (pandas reload), PDFs ≤ 8 MB (PDF-Editor, fill_pdf_form), photos ≤ 8 MB (bild_ansehen/edit_image on later turns)
    pdf_fillable BOOLEAN NOT NULL DEFAULT FALSE, -- PDFs: AcroForm found at upload (isFillablePdf); bytes alone no longer imply a form
    document_id UUID,             -- Qdrant doc id when a large prose doc was embedded — follow-up turns retrieve via RAG
    content_hash TEXT,            -- md5 of the trimmed extracted text (name+size for binaries) — one row per file per thread

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Chat thread attachments indexes
CREATE INDEX IF NOT EXISTS idx_thread_attachments_thread ON chat_thread_attachments(thread_id);
CREATE INDEX IF NOT EXISTS idx_thread_attachments_created ON chat_thread_attachments(thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_thread_attachments_user ON chat_thread_attachments(user_id);
CREATE INDEX IF NOT EXISTS idx_thread_attachments_message_id ON chat_thread_attachments(message_id);
-- Re-sending the same file on a later turn must not create a second row: it
-- would reach the model twice and pay for a second LLM summary.
CREATE UNIQUE INDEX IF NOT EXISTS idx_thread_attachments_content
  ON chat_thread_attachments(thread_id, content_hash)
  WHERE thread_id IS NOT NULL AND content_hash IS NOT NULL;

-- Chat triggers
CREATE TRIGGER update_chat_threads_updated_at
    BEFORE UPDATE ON chat_threads
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();



-- ============================================================================
-- Section: User memory (explicit — what the person asked the assistant to keep)
-- ============================================================================

CREATE TABLE IF NOT EXISTS user_memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('anweisung', 'fakt')),
    text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 400),
    source TEXT NOT NULL CHECK (source IN ('chat', 'manual', 'auto', 'import')),
    thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL,
    -- Projekt-Gedächtnis: NULL = gilt überall, sonst nur in Chats dieses Projekts.
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_memories_user ON user_memories(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_memories_user_group ON user_memories(user_id, group_id);


-- ============================================================================
-- Section: In-App Notifications
-- ============================================================================

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT,
    metadata JSONB DEFAULT '{}',
    action_url TEXT,
    group_key TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
    ON notifications (user_id, created_at DESC)
    WHERE is_read = FALSE;

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
    ON notifications (user_id, created_at DESC);

-- ============================================================================
-- Section: Monitor Snapshots (Themen-Monitor)
-- ============================================================================

CREATE TABLE IF NOT EXISTS monitor_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    total_articles INT NOT NULL,
    sources TEXT[] NOT NULL,
    topic_scores JSONB NOT NULL,
    articles JSONB NOT NULL DEFAULT '[]', -- legacy blob; superseded by monitor_articles
    keywords JSONB DEFAULT '[]',
    social_trends JSONB DEFAULT '[]', -- German list only; kept for rows predating social_trends_by_locale
    social_trends_by_locale JSONB DEFAULT '{}' -- {"de": [...], "at": [...]}
);

CREATE INDEX IF NOT EXISTS idx_monitor_snapshots_created ON monitor_snapshots(created_at DESC);

-- Normalized, deduplicated article store for watcher search (replaces the
-- snapshot `articles` JSONB blob). Trigram indexes back the ILIKE searches.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS monitor_articles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    url TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    excerpt TEXT DEFAULT '',
    source TEXT NOT NULL,
    locale TEXT NOT NULL DEFAULT 'de',
    published_at TIMESTAMPTZ,
    primary_topic TEXT,
    topic_scores JSONB DEFAULT '{}',
    first_seen_at TIMESTAMPTZ DEFAULT now(),
    last_seen_at TIMESTAMPTZ DEFAULT now(),
    top_nouns JSONB DEFAULT '[]',
    lands TEXT[] NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_monitor_articles_title_trgm ON monitor_articles USING GIN(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_monitor_articles_excerpt_trgm ON monitor_articles USING GIN(excerpt gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_monitor_articles_seen ON monitor_articles(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitor_articles_locale ON monitor_articles(locale);
CREATE INDEX IF NOT EXISTS idx_monitor_articles_topic ON monitor_articles(primary_topic);


-- ════════════════════════════════════════════════════════════════════════════
-- SECTION: BOARD COMMENTS & REACTIONS
-- Threaded comments on board cards with emoji reactions and @mentions
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS board_comments (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    board_id        UUID NOT NULL REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    card_id         TEXT NOT NULL,
    parent_id       UUID REFERENCES board_comments(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    content         TEXT,
    blocks          JSONB NOT NULL DEFAULT '[]'::jsonb,
    mentioned_user_ids UUID[] DEFAULT '{}',
    is_edited       BOOLEAN NOT NULL DEFAULT FALSE,
    edited_at       TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS board_comment_reactions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    comment_id      UUID NOT NULL REFERENCES board_comments(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    emoji           TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (comment_id, user_id, emoji)
);

CREATE TRIGGER set_board_comments_updated_at
    BEFORE UPDATE ON board_comments
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_board_comments_board_card ON board_comments(board_id, card_id, created_at);
CREATE INDEX IF NOT EXISTS idx_board_comments_parent ON board_comments(parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_board_comments_user ON board_comments(user_id);
CREATE INDEX IF NOT EXISTS idx_board_comments_mentioned ON board_comments USING gin(mentioned_user_ids) WHERE mentioned_user_ids != '{}';
CREATE INDEX IF NOT EXISTS idx_board_comment_reactions_comment ON board_comment_reactions(comment_id);

-- Comments on marketplace items (zz_20261020_entity_comments.sql, notebooks since
-- zz_20261020b_entity_comments_notebook.sql), keyed like
-- likes: `(entity_type, entity_id)` with the item's marketplace ref, no FK.
CREATE TABLE IF NOT EXISTS entity_comments (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL
        CHECK (entity_type IN ('agent', 'recipe', 'template', 'studio_asset', 'notebook')),
    entity_id   TEXT NOT NULL,
    user_id     UUID REFERENCES profiles(id) ON DELETE SET NULL,
    body        TEXT NOT NULL,
    parent_id   UUID REFERENCES entity_comments(id) ON DELETE SET NULL,
    moderation  TEXT NOT NULL DEFAULT 'ok' CHECK (moderation IN ('ok', 'hidden', 'removed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_entity_comments_entity
    ON entity_comments (entity_type, entity_id, created_at);
CREATE INDEX IF NOT EXISTS idx_entity_comments_parent
    ON entity_comments (parent_id) WHERE parent_id IS NOT NULL;

-- Emoji reactions: one nullable FK column per reactable entity, exactly one set;
-- reactions on a marketplace item carry the item pair instead (counts as one).
-- ON DELETE CASCADE removes reactions together with their target.
-- The deprecated columns agent_id, agent_comment_id and template_comment_id
-- (zz_20261013b/d, always NULL since zz_20261020) exist only in migrations:
-- their FK targets user_agents/agent_comments/template_comments are created there.
CREATE TABLE IF NOT EXISTS entity_reactions (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id           UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    emoji             TEXT NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    group_share_id    UUID REFERENCES group_content_shares(id) ON DELETE CASCADE,
    group_comment_id  UUID REFERENCES group_share_comments(id) ON DELETE CASCADE,
    board_comment_id  UUID REFERENCES board_comments(id) ON DELETE CASCADE,
    entity_comment_id UUID REFERENCES entity_comments(id) ON DELETE CASCADE,
    item_type         TEXT,
    item_id           TEXT,
    CONSTRAINT entity_reactions_item_type
        CHECK (item_type IN ('agent', 'recipe', 'template', 'studio_asset', 'notebook')),
    CONSTRAINT entity_reactions_item_pair CHECK ((item_type IS NULL) = (item_id IS NULL)),
    CONSTRAINT entity_reactions_one_target
        CHECK (num_nonnulls(group_share_id, group_comment_id, board_comment_id,
                            entity_comment_id, item_id) = 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_entity_reactions_group_share
    ON entity_reactions (group_share_id, user_id, emoji) WHERE group_share_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_entity_reactions_group_comment
    ON entity_reactions (group_comment_id, user_id, emoji) WHERE group_comment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_entity_reactions_board_comment
    ON entity_reactions (board_comment_id, user_id, emoji) WHERE board_comment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_entity_reactions_entity_comment
    ON entity_reactions (entity_comment_id, user_id, emoji) WHERE entity_comment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_entity_reactions_item
    ON entity_reactions (item_type, item_id, user_id, emoji) WHERE item_id IS NOT NULL;

-- Papierkorb (zz_20260929_trash_deleted_at.sql). user_agents, user_text_forms,
-- recurring_tasks und user_letterheads entstehen erst in Migrationen; dort legt
-- die Migration die Spalte an. Partielle Indizes und CHECK stehen nur dort —
-- auch die Eindeutigkeit von user_sites.subdomain und custom_prompts.slug, die
-- nur unter lebenden Zeilen gilt (zz_20260929b_trash_partial_unique.sql).
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
-- Temporärer Chat (zz_20261203c_chat_threads_is_temporary.sql).
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS is_temporary BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_chat_threads_temporary ON chat_threads (created_at) WHERE is_temporary = true;
-- „Chat behalten“ (zz_20261223_chat_threads_kept_at.sql).
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS kept_at TIMESTAMPTZ NULL;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE shared_media ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE subtitler_projects ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;

-- zz_20261117b_subtitler_source_system_media.sql (nach system_media und subtitler_projects)
ALTER TABLE subtitler_projects ADD COLUMN IF NOT EXISTS source_system_media_id UUID NULL REFERENCES system_media(id) ON DELETE SET NULL;
ALTER TABLE user_templates ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE custom_prompts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE user_sites ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE user_documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE user_knowledge ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
ALTER TABLE groups ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;

-- Reisekostenabrechnungen (zz_20261008_reisekosten_abrechnungen.sql).
CREATE TABLE IF NOT EXISTS reisekosten_abrechnungen (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    slug_suffix TEXT NOT NULL,
    titel TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'entwurf' CHECK (status IN ('entwurf', 'eingereicht')),
    state JSONB NOT NULL,
    belege JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_reisekosten_abrechnungen_user_updated
    ON reisekosten_abrechnungen (user_id, updated_at DESC) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_reisekosten_abrechnungen_slug_suffix
    ON reisekosten_abrechnungen (slug_suffix) WHERE deleted_at IS NULL;

-- Purge-Worker: abgelaufene Papierkorb-Zeilen.
CREATE INDEX IF NOT EXISTS idx_reisekosten_abrechnungen_trashed
    ON reisekosten_abrechnungen (deleted_at) WHERE deleted_at IS NOT NULL;

-- Feste Reisekosten-Angaben + Chat-Bezug (zz_20261214_reisekosten_profile.sql).
CREATE TABLE IF NOT EXISTS reisekosten_profile (
    user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    funktion TEXT NOT NULL DEFAULT '',
    wahl_beschluss_vom TEXT NOT NULL DEFAULT '',
    strasse TEXT NOT NULL DEFAULT '',
    hausnr TEXT NOT NULL DEFAULT '',
    plz TEXT NOT NULL DEFAULT '',
    ort TEXT NOT NULL DEFAULT '',
    telefon TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE reisekosten_abrechnungen
    ADD COLUMN IF NOT EXISTS thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reisekosten_abrechnungen_thread
    ON reisekosten_abrechnungen (user_id, thread_id) WHERE thread_id IS NOT NULL AND deleted_at IS NULL;

-- Explainables (zz_20261009_explainables.sql).
CREATE TABLE IF NOT EXISTS explainables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL,
    source_message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
    slug_suffix VARCHAR(12) NOT NULL,
    title TEXT NOT NULL,
    content JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'images_pending'
        CHECK (status IN ('images_pending', 'ready', 'failed')),
    share_mode TEXT NOT NULL DEFAULT 'private'
        CHECK (share_mode IN ('private', 'authenticated', 'public')),
    share_token VARCHAR(32),
    reserved_units INTEGER NOT NULL DEFAULT 0,
    reserved_day DATE,
    claim_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_explainables_user_created
    ON explainables (user_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_explainables_slug_suffix
    ON explainables (slug_suffix) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_explainables_share_token
    ON explainables (share_token) WHERE share_token IS NOT NULL;

-- Bild-Worker-Queue.
CREATE INDEX IF NOT EXISTS idx_explainables_images_pending
    ON explainables (created_at) WHERE status = 'images_pending';

-- Purge-Worker: abgelaufene Papierkorb-Zeilen.
CREATE INDEX IF NOT EXISTS idx_explainables_trashed
    ON explainables (deleted_at) WHERE deleted_at IS NOT NULL;

-- Podcasts (zz_20261010_podcasts.sql).
CREATE TABLE IF NOT EXISTS podcasts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    slug_suffix VARCHAR(12) NOT NULL,
    title TEXT NOT NULL,
    source_text TEXT NOT NULL,
    script JSONB,
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'scripting', 'voicing', 'ready', 'failed')),
    error TEXT,
    voice_a VARCHAR(16) NOT NULL,
    voice_b VARCHAR(16) NOT NULL,
    locale VARCHAR(5) NOT NULL DEFAULT 'de-DE'
        CHECK (locale IN ('de-DE', 'de-AT')),
    media_id UUID REFERENCES shared_media(id) ON DELETE SET NULL,
    duration_seconds REAL,
    claim_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_podcasts_user_created
    ON podcasts (user_id, created_at DESC);

-- Worker-Queue.
CREATE INDEX IF NOT EXISTS idx_podcasts_pending
    ON podcasts (created_at) WHERE status IN ('queued', 'scripting', 'voicing');

-- zz_20261010b_podcasts_slug_trash.sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_podcasts_slug_suffix
    ON podcasts (slug_suffix) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_podcasts_trashed
    ON podcasts (deleted_at) WHERE deleted_at IS NOT NULL;

-- zz_20261014_studio_assets.sql
CREATE TABLE IF NOT EXISTS studio_assets (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('sticker', 'background')),
    title       TEXT NOT NULL CHECK (char_length(title) <= 120),
    tags        JSONB NOT NULL DEFAULT '[]'::jsonb,
    media_id    UUID NOT NULL REFERENCES shared_media(id) ON DELETE CASCADE,
    src         TEXT NOT NULL,
    width       INTEGER NOT NULL,
    height      INTEGER NOT NULL,
    source      TEXT NOT NULL CHECK (source IN ('upload', 'cutout', 'badge')),
    visibility  TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
    was_public  BOOLEAN NOT NULL DEFAULT FALSE,
    audience    TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('de-DE', 'de-AT', 'all')),
    moderation  TEXT NOT NULL DEFAULT 'ok' CHECK (moderation IN ('ok', 'hidden', 'removed')),
    -- zz_20261022_studio_assets_official.sql
    is_official BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_studio_assets_user_created
    ON studio_assets (user_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_studio_assets_shop
    ON studio_assets (kind, audience, created_at DESC)
    WHERE visibility = 'public' AND moderation = 'ok' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_studio_assets_trashed
    ON studio_assets (deleted_at) WHERE deleted_at IS NOT NULL;

-- One asset per image, trashed rows included: the purge of one would delete
-- the file another still shows.
CREATE UNIQUE INDEX IF NOT EXISTS uq_studio_assets_media
    ON studio_assets (media_id);

-- zz_20261014b_content_reports.sql
CREATE TABLE IF NOT EXISTS content_reports (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    kind         TEXT NOT NULL,
    target_id    TEXT NOT NULL,
    reporter_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    reason       TEXT NOT NULL,
    note         TEXT NULL,
    excerpt      TEXT NULL,
    group_id     UUID NULL,
    thread_id    TEXT NULL,
    status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
    resolution   TEXT NULL CHECK (resolution IN ('removed', 'restored', 'dismissed')),
    resolved_by  UUID NULL REFERENCES profiles(id) ON DELETE SET NULL,
    resolved_at  TIMESTAMPTZ NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One open report per reporter and target; after a resolution they may report again.
CREATE UNIQUE INDEX IF NOT EXISTS uq_content_reports_open_reporter_target
    ON content_reports (reporter_id, kind, target_id) WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_content_reports_status_created
    ON content_reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_content_reports_target
    ON content_reports (kind, target_id);

-- zz_20261102_collection_subscriptions.sql
CREATE TABLE IF NOT EXISTS collection_subscriptions (
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    collection_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, collection_id)
);

-- zz_20261106_daily_briefing.sql
CREATE TABLE IF NOT EXISTS daily_briefings (
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'created', 'skipped', 'failed')),
    opened_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, day)
);

CREATE INDEX IF NOT EXISTS idx_daily_briefings_thread ON daily_briefings(thread_id) WHERE thread_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS monitor_lagebilder (
    id BIGSERIAL PRIMARY KEY,
    locale TEXT NOT NULL CHECK (locale IN ('de', 'at')),
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_monitor_lagebilder_locale_generated ON monitor_lagebilder(locale, generated_at DESC);

-- Grünerator Wrapped: frozen stories per edition (services/wrapped/).
CREATE TABLE IF NOT EXISTS wrapped_snapshots (
    edition TEXT NOT NULL,
    ref TEXT NOT NULL,
    payload JSONB NOT NULL,
    computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,
    PRIMARY KEY (edition, ref)
);

CREATE TABLE IF NOT EXISTS antragsgruen_hosted_sites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    subdomain TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'created' CHECK (kind IN ('created', 'connected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_antragsgruen_hosted_sites_user ON antragsgruen_hosted_sites(user_id);

CREATE TABLE IF NOT EXISTS nuudel_polls (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('date', 'classic')),
    title TEXT NOT NULL,
    poll_id TEXT NOT NULL UNIQUE,
    admin_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nuudel_polls_user ON nuudel_polls(user_id, created_at DESC);

-- zz_20261119_user_sites_publishing.sql
ALTER TABLE user_sites ADD COLUMN IF NOT EXISTS published_snapshot JSONB NULL;
ALTER TABLE user_sites ADD COLUMN IF NOT EXISTS legal JSONB NULL;
ALTER TABLE user_sites
    ADD COLUMN IF NOT EXISTS moderation TEXT NOT NULL DEFAULT 'ok'
        CHECK (moderation IN ('ok', 'hidden', 'removed'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS sites_unlocked BOOLEAN;

CREATE INDEX IF NOT EXISTS idx_user_sites_user_live
    ON user_sites (user_id) WHERE deleted_at IS NULL;

-- zz_20261125_site_members.sql
ALTER TABLE user_sites ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES groups(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS site_members (
    site_id    UUID NOT NULL REFERENCES user_sites(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    role       TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
    added_by   UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (site_id, user_id)
);

CREATE INDEX IF NOT EXISTS site_members_user ON site_members (user_id);
CREATE INDEX IF NOT EXISTS user_sites_group ON user_sites (group_id) WHERE group_id IS NOT NULL;

INSERT INTO site_members (site_id, user_id, role)
SELECT id, user_id, 'admin' FROM user_sites WHERE user_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- PDF-Editor: sources per document (bytes live on disk under uploads/pdf-editor/<documentId>/)
-- and anchored comment threads. Both hang off collaborative_documents (document_subtype = 'pdf'),
-- so the Papierkorb trash state lives on the parent row; readers must join it.
CREATE TABLE IF NOT EXISTS pdf_document_files (
    document_id UUID PRIMARY KEY REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    sources JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pdf_document_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    parent_id UUID NULL REFERENCES pdf_document_comments(id) ON DELETE CASCADE,
    page_id UUID NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    author_id UUID NULL REFERENCES profiles(id) ON DELETE SET NULL,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
    resolved BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pdf_document_comments_doc
    ON pdf_document_comments(document_id, created_at);

-- zz_20261206_support_threads.sql
-- Support: threads between a person and the instance admins, one per problem.
-- Hard deleted with the profile (CASCADE), no Papierkorb. "Unbeantwortet" is an
-- open thread whose last_sender_role = 'user'; read state per side, one shared
-- state for all admins. A new message reopens a resolved thread.
CREATE TABLE IF NOT EXISTS support_threads (
    id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id            UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title              TEXT NOT NULL,
    status             TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    resolved_at        TIMESTAMPTZ NULL,
    last_message_at    TIMESTAMPTZ NULL,
    last_sender_role   TEXT NULL CHECK (last_sender_role IN ('user', 'admin')),
    user_last_read_at  TIMESTAMPTZ NULL,
    admin_last_read_at TIMESTAMPTZ NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_threads_user
    ON support_threads (user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_threads_status
    ON support_threads (status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    thread_id    UUID NOT NULL REFERENCES support_threads(id) ON DELETE CASCADE,
    sender_id    UUID NULL REFERENCES profiles(id) ON DELETE SET NULL,
    sender_role  TEXT NOT NULL CHECK (sender_role IN ('user', 'admin')),
    body         TEXT NOT NULL,
    page_context JSONB NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_thread_created
    ON support_messages (thread_id, created_at);

-- The optional page screenshot of a user message (JPEG, client-capped at 2000px).
CREATE TABLE IF NOT EXISTS support_attachments (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id  UUID NOT NULL REFERENCES support_messages(id) ON DELETE CASCADE,
    mime        TEXT NOT NULL,
    data        BYTEA NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_attachments_message
    ON support_attachments (message_id);

-- zz_20261209e_created_via.sql (counter triggers stay in the migration)
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS created_via TEXT DEFAULT 'ui'
    CHECK (created_via IN ('ui', 'chat', 'job', 'copy'));
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS created_via TEXT DEFAULT 'ui'
    CHECK (created_via IN ('ui', 'chat', 'job', 'copy'));

-- Vorabzugang („Next“, services/earlyAccess/): eine Zeile je Person und
-- Funktion. Ohne granted_at ist es eine Anfrage, mit granted_at die Freischaltung.
CREATE TABLE IF NOT EXISTS early_access_requests (
    user_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    feature      TEXT NOT NULL,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    granted_at   TIMESTAMPTZ,
    granted_by   UUID REFERENCES profiles(id) ON DELETE SET NULL,
    PRIMARY KEY (user_id, feature)
);

-- Stufe einer Funktion je Land (/admin/next): nur Admins, Next oder alle. Nur
-- Abweichungen: ohne Zeile gilt DEFAULT_STAGES in services/earlyAccess/.
CREATE TABLE IF NOT EXISTS early_access_stages (
    feature    TEXT NOT NULL,
    country    TEXT NOT NULL CHECK (country IN ('de-DE', 'de-AT')),
    stage      TEXT NOT NULL CHECK (stage IN ('admins', 'next', 'all')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    PRIMARY KEY (feature, country)
);

-- zz_20261230_calendar_subscriptions.sql
CREATE TABLE IF NOT EXISTS calendar_subscriptions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name              TEXT NOT NULL,
    kind              TEXT NOT NULL CHECK (kind IN ('link', 'file')),
    content_encrypted TEXT NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_calendar_subscriptions_user ON calendar_subscriptions (user_id);

-- zz_20261230b_calendar_feeds.sql
CREATE TABLE IF NOT EXISTS calendar_feeds (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    group_id        UUID REFERENCES groups(id) ON DELETE CASCADE,
    sources         TEXT[] NOT NULL CHECK (sources <@ ARRAY['recording', 'poll', 'card', 'event']),
    token_hash      TEXT NOT NULL UNIQUE,
    token_encrypted TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (user_id, group_id)
);

-- zz_20261231_calendar_events.sql
CREATE TABLE IF NOT EXISTS calendars (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    color      TEXT NOT NULL CHECK (color IN
                   ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_calendars_user ON calendars (user_id);

-- Ohne group_id und calendar_id liegt ein Termin in „Termine“. Mit Uhrzeit sind
-- starts_at/ends_at gesetzt, ganztägig first_day/last_day (beide eingeschlossen).
CREATE TABLE IF NOT EXISTS calendar_events (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    group_id    UUID REFERENCES groups(id) ON DELETE SET NULL,
    calendar_id UUID REFERENCES calendars(id) ON DELETE SET NULL,
    title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    location    TEXT CHECK (char_length(location) <= 300),
    description TEXT CHECK (char_length(description) <= 5000),
    starts_at   TIMESTAMPTZ,
    ends_at     TIMESTAMPTZ,
    first_day   DATE,
    last_day    DATE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ,
    CONSTRAINT calendar_events_one_place CHECK (group_id IS NULL OR calendar_id IS NULL),
    CONSTRAINT calendar_events_one_time CHECK (
        (starts_at IS NOT NULL AND ends_at IS NOT NULL AND first_day IS NULL AND last_day IS NULL
            AND ends_at >= starts_at)
        OR (starts_at IS NULL AND ends_at IS NULL AND first_day IS NOT NULL AND last_day IS NOT NULL
            AND last_day >= first_day))
);
CREATE INDEX IF NOT EXISTS idx_calendar_events_user
    ON calendar_events (user_id, starts_at, first_day) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_group
    ON calendar_events (group_id, starts_at, first_day)
    WHERE deleted_at IS NULL AND group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_calendar
    ON calendar_events (calendar_id) WHERE calendar_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_trashed
    ON calendar_events (deleted_at) WHERE deleted_at IS NOT NULL;

-- zz_20270101_calendar_event_reminders.sql
CREATE TABLE IF NOT EXISTS calendar_event_reminders (
    event_id  UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    lead      TEXT NOT NULL CHECK (lead IN ('10m', '30m', '1h', '1d')),
    -- Was beim Einstellen schon verstrichen war, wird nicht nachgeholt.
    set_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Der Beginn, an den schon erinnert wurde. Ein verschobener Termin hat einen anderen.
    sent_for  TIMESTAMPTZ,
    PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_calendar_event_reminders_user
    ON calendar_event_reminders (user_id);

-- Je Termin und Projekt höchstens eine. `known` ist der Stand, den die Mitglieder zuletzt
-- kannten, NULL für keinen; verglichen wird erst beim Verschicken.
CREATE TABLE IF NOT EXISTS calendar_event_notices (
    event_id  UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    group_id  UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    actor_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    known     JSONB,
    due_at    TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (event_id, group_id)
);

-- zz_20270104_mail_inbox.sql
CREATE TABLE IF NOT EXISTS mail_inbox_addresses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  -- Retired ones stay: a local part is never reassigned.
  local_part TEXT NOT NULL UNIQUE,
  retired_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_inbox_addresses_active
  ON mail_inbox_addresses (user_id) WHERE retired_at IS NULL;
-- The partial index above does not cover retired rows.
CREATE INDEX IF NOT EXISTS idx_mail_inbox_addresses_user
  ON mail_inbox_addresses (user_id);

CREATE TABLE IF NOT EXISTS mail_inbox_senders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  -- Lower-cased.
  email TEXT NOT NULL,
  token_hash TEXT,
  token_expires_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, email)
);
-- One person only can hold a confirmed address.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_inbox_senders_confirmed
  ON mail_inbox_senders (email) WHERE confirmed_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS mail_inbox_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  slug_suffix TEXT NOT NULL UNIQUE,
  -- Message-ID, else sha256 of the raw mail.
  message_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('accepted','rejected')),
  reject_reason TEXT,
  authentic BOOLEAN NOT NULL DEFAULT false,
  spam_suspect BOOLEAN NOT NULL DEFAULT false,
  from_address TEXT NOT NULL,
  -- Only this person's own address.
  to_address TEXT NOT NULL,
  subject TEXT,
  sent_at TIMESTAMPTZ,
  body_text TEXT NOT NULL DEFAULT '',
  -- <uuid>.eml, NULL when rejected.
  raw_file TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  UNIQUE (user_id, message_key)
);
CREATE INDEX IF NOT EXISTS idx_mail_inbox_messages_user
  ON mail_inbox_messages (user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_mail_inbox_messages_trashed
  ON mail_inbox_messages (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS mail_inbox_attachments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  message_id UUID NOT NULL REFERENCES mail_inbox_messages(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mail_inbox_attachments_message
  ON mail_inbox_attachments (message_id);
