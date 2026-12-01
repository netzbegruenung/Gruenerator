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
