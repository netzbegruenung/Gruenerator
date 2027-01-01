-- Copying a chat (routes/chat/services/threadForkService.ts) inserts the
-- original's messages again. They must not count as new messages in the
-- statistics; what the person writes in the copy afterwards does.
--
-- A copied message keeps the created_at of the original, so it is older than
-- the thread it sits in. No other writer sets created_at. NULL = a thread from
-- before created_via existed (zz_20261209e), which may be a copy too.
-- Read by services/wrapped/yearActivity.ts and services/usage/*Stats.ts.
CREATE OR REPLACE FUNCTION chat_message_is_copied(
    p_created_via TEXT,
    p_thread_created_at TIMESTAMPTZ,
    p_message_created_at TIMESTAMPTZ
) RETURNS BOOLEAN AS $$
    SELECT coalesce(p_created_via, 'copy') = 'copy'
           AND coalesce(p_message_created_at < p_thread_created_at, false);
$$ LANGUAGE sql IMMUTABLE;

-- Replaces the generic trigger for this table. An AFTER ROW trigger fires at
-- the end of the statement, so it sees the thread the same statement inserted.
CREATE OR REPLACE FUNCTION trg_count_chat_message_creation() RETURNS TRIGGER AS $$
BEGIN
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM chat_threads t
             WHERE t.id = NEW.thread_id
               AND chat_message_is_copied(t.created_via, t.created_at, NEW.created_at)
        ) THEN
            PERFORM count_platform_creation('chat_messages', '', NEW.user_id::text);
        END IF;
    EXCEPTION WHEN others THEN
        RAISE WARNING 'platform_creation_daily trigger on chat_messages: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS count_creation ON chat_messages;
CREATE TRIGGER count_creation AFTER INSERT ON chat_messages
    FOR EACH ROW WHEN (NEW.role = 'user')
    EXECUTE FUNCTION trg_count_chat_message_creation();
