-- Who created a document or chat thread: `ui` (a person), `chat` (the chat
-- on a person's order), `job` (an automatic run), `copy`. Values are
-- `creationOriginSchema` in @gruenerator/contracts. Existing rows stay NULL:
-- nobody knows anymore. New rows default to `ui`; every other origin is set
-- by its INSERT, because the counter trigger below fires at insert time and
-- never sees a value written later.
ALTER TABLE collaborative_documents ADD COLUMN IF NOT EXISTS created_via TEXT;
ALTER TABLE collaborative_documents ALTER COLUMN created_via SET DEFAULT 'ui';
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS created_via TEXT;
ALTER TABLE chat_threads ALTER COLUMN created_via SET DEFAULT 'ui';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'collaborative_documents_created_via_check') THEN
        ALTER TABLE collaborative_documents ADD CONSTRAINT collaborative_documents_created_via_check
            CHECK (created_via IN ('ui', 'chat', 'job', 'copy'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chat_threads_created_via_check') THEN
        ALTER TABLE chat_threads ADD CONSTRAINT chat_threads_created_via_check
            CHECK (created_via IN ('ui', 'chat', 'job', 'copy'));
    END IF;
END $$;

-- The subtype the statistics count. A person's own creation keeps its kind
-- (document type, chat type); everything else is counted by its origin.
-- Mirrors LIVE_SOURCES in services/usage/adminContentStats.ts.
CREATE OR REPLACE FUNCTION document_creation_subtype(p_created_via TEXT, p_document_subtype TEXT)
RETURNS TEXT AS $$
    SELECT CASE WHEN p_created_via IN ('chat', 'job', 'copy') THEN p_created_via
                ELSE coalesce(p_document_subtype, 'docs') END;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION chat_thread_creation_subtype(p_created_via TEXT, p_doc_id UUID, p_thread_type TEXT)
RETURNS TEXT AS $$
    SELECT CASE WHEN p_created_via IN ('chat', 'job', 'copy') THEN p_created_via
                WHEN p_doc_id IS NOT NULL THEN 'dokument'
                ELSE coalesce(p_thread_type, 'chat') END;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION trg_count_document_creation() RETURNS TRIGGER AS $$
BEGIN
    BEGIN
        PERFORM count_platform_creation(
            'documents',
            document_creation_subtype(NEW.created_via, NEW.document_subtype),
            NEW.created_by::text
        );
    EXCEPTION WHEN others THEN
        RAISE WARNING 'platform_creation_daily trigger on collaborative_documents: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS count_creation ON collaborative_documents;
CREATE TRIGGER count_creation AFTER INSERT ON collaborative_documents
    FOR EACH ROW WHEN (coalesce(NEW.document_subtype, 'docs') <> 'canvas')
    EXECUTE FUNCTION trg_count_document_creation();

CREATE OR REPLACE FUNCTION trg_count_chat_thread_creation() RETURNS TRIGGER AS $$
BEGIN
    BEGIN
        PERFORM count_platform_creation(
            'chats',
            chat_thread_creation_subtype(NEW.created_via, NEW.doc_id, NEW.thread_type),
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
                chat_thread_creation_subtype(OLD.created_via, OLD.doc_id, OLD.thread_type),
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

-- The two-argument version from zz_20261209d is no longer called.
DROP FUNCTION IF EXISTS chat_thread_creation_subtype(UUID, TEXT);
