-- Chatbot sources beyond the released notebooks: the published Website's pages and blog
-- articles (opt-in per Chatbot) and fixed answers. Both are read into one notebook of the owner
-- (source_notebook_id); source_docs maps each source key to its document id and content hash,
-- so a sync re-embeds only what changed.
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS use_site_content BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS faq JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS source_notebook_id TEXT;
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS source_docs JSONB NOT NULL DEFAULT '{}'::jsonb;
