-- platform_creation_daily: count what was created, split by where it came
-- from. Mirrors LIVE_SOURCES in services/usage/adminContentStats.ts; rows
-- written before this migration keep their old subtype.

-- Chats: a doc chat (`doc_id`) is opened with its side panel, not started.
-- The delete trigger must use the same subtype, or its -1 lands elsewhere.
CREATE OR REPLACE FUNCTION chat_thread_creation_subtype(p_doc_id UUID, p_thread_type TEXT)
RETURNS TEXT AS $$
    SELECT CASE WHEN p_doc_id IS NOT NULL THEN 'dokument' ELSE coalesce(p_thread_type, 'chat') END;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION trg_count_chat_thread_creation() RETURNS TRIGGER AS $$
BEGIN
    BEGIN
        PERFORM count_platform_creation(
            'chats',
            chat_thread_creation_subtype(NEW.doc_id, NEW.thread_type),
            NEW.user_id::text
        );
    EXCEPTION WHEN others THEN
        RAISE WARNING 'platform_creation_daily trigger on chat_threads: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_count_chat_thread_delete() RETURNS TRIGGER AS $$
BEGIN
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM chat_messages WHERE thread_id = OLD.id AND role = 'user'
        ) THEN
            PERFORM count_platform_creation(
                'chats',
                chat_thread_creation_subtype(OLD.doc_id, OLD.thread_type),
                OLD.user_id::text,
                -1,
                (coalesce(OLD.created_at, now()) AT TIME ZONE 'Europe/Berlin')::date
            );
        END IF;
    EXCEPTION WHEN others THEN
        RAISE WARNING 'platform_creation_daily trigger on chat_threads delete: %', SQLERRM;
    END;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS count_creation ON chat_threads;
CREATE TRIGGER count_creation AFTER INSERT ON chat_threads
    FOR EACH ROW EXECUTE FUNCTION trg_count_chat_thread_creation();

-- KI images: the sharepic pipeline files painted backgrounds, cut-outs and
-- infographic illustrations as KI rows; split them from images people asked for.
CREATE OR REPLACE FUNCTION trg_count_ai_image_creation() RETURNS TRIGGER AS $$
BEGIN
    BEGIN
        PERFORM count_platform_creation(
            'ai_images',
            CASE WHEN NEW.upload_source = 'sharepic-illustration' THEN 'infografik'
                 WHEN NEW.original_filename = 'sharepic-hintergrund.jpg' THEN 'sharepic_hintergrund'
                 WHEN NEW.original_filename = 'sharepic-freigestellt.png' THEN 'freigestellt'
                 WHEN NEW.upload_source = 'ai_generated' THEN 'chat'
                 ELSE 'studio' END,
            NEW.user_id::text
        );
    EXCEPTION WHEN others THEN
        RAISE WARNING 'platform_creation_daily trigger on shared_media: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS count_creation ON shared_media;
CREATE TRIGGER count_creation AFTER INSERT ON shared_media
    FOR EACH ROW WHEN (NEW.media_type = 'image' AND NEW.content_origin = 'ki')
    EXECUTE FUNCTION trg_count_ai_image_creation();

-- Text generations: a failed one created nothing. `success` is set at insert.
DROP TRIGGER IF EXISTS count_creation ON generation_logs;
CREATE TRIGGER count_creation AFTER INSERT ON generation_logs
    FOR EACH ROW WHEN (NEW.success IS NOT FALSE)
    EXECUTE FUNCTION trg_count_platform_creation('text_generations', 'user_id', 'generation_type', 'unbekannt');

-- Templates: `type` is 'template' on every row; `template_type` says what kind.
DROP TRIGGER IF EXISTS count_creation ON user_templates;
CREATE TRIGGER count_creation AFTER INSERT ON user_templates
    FOR EACH ROW EXECUTE FUNCTION trg_count_platform_creation('templates', 'user_id', 'template_type', 'template');
