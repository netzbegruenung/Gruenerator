-- Every PDF chat attachment up to 8 MB now keeps its bytes (the PDF-Editor opens it
-- from there); whether it is a fillable form moves into its own column (#6197).
-- The backfill runs only in the pass that adds the column: until now only fillable
-- PDFs kept bytes, but a re-run after new plain PDFs were stored must not mark them.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'chat_thread_attachments' AND column_name = 'pdf_fillable'
  ) THEN
    ALTER TABLE chat_thread_attachments
      ADD COLUMN pdf_fillable boolean NOT NULL DEFAULT false;
    UPDATE chat_thread_attachments
    SET pdf_fillable = true
    WHERE mime_type = 'application/pdf' AND file_data IS NOT NULL;
  END IF;
END $$;
