-- The PDF-Editor stores its documents as collaborative_documents rows with
-- document_subtype = 'pdf'. The subtype CHECK is a closed list, so without 'pdf' every
-- upload fails with 23514. Re-created like zz_20261121_video_projects.sql, NOT VALID.
-- Keep the list in sync with COLLAB_SUBTYPE_VALUES in the contracts package.
ALTER TABLE collaborative_documents DROP CONSTRAINT IF EXISTS collaborative_documents_document_subtype_check;

ALTER TABLE collaborative_documents
    ADD CONSTRAINT collaborative_documents_document_subtype_check
    CHECK (
        document_subtype IN (
            'blank', 'docs', 'antrag', 'pressemitteilung', 'protokoll', 'notizen',
            'redaktionsplan', 'checkliste', 'einladung', 'tabelle', 'boards',
            'canvas', 'sheets', 'presentations', 'video', 'pdf'
        )
    ) NOT VALID;
