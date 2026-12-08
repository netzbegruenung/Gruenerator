-- Designs in platform_creation_daily: count by what was made, not by template.
-- Nearly every canvas sits on the same blank page (`freeform`, `freeform-at`,
-- `freeform-gj`), so template_type split nothing that mattered, while slides,
-- print sheets and profile pictures all counted as "Sharepics & Designs".
--
-- Mirrors the CASE of `designs` in services/usage/adminContentStats.ts, minus
-- the chat/studio split: a chat sharepic is bound in chat_thread_canvases only
-- AFTER its canvas row is inserted, so the trigger cannot tell them apart and
-- writes `sharepic` for both. Rows written before this migration keep their
-- template_type subtype; the admin view labels them as the old count.
CREATE OR REPLACE FUNCTION trg_count_canvas_creation() RETURNS TRIGGER AS $$
BEGIN
    BEGIN
        PERFORM count_platform_creation(
            'designs',
            CASE WHEN NEW.format LIKE 'slide-%' THEN 'praesentation'
                 WHEN NEW.format LIKE 'print-%' THEN 'print'
                 WHEN NEW.template_type = 'profilbild' THEN 'profilbild'
                 ELSE 'sharepic' END,
            (SELECT created_by::text FROM collaborative_documents WHERE id = NEW.document_id)
        );
    EXCEPTION WHEN others THEN
        RAISE WARNING 'platform_creation_daily trigger on canvas_documents: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
