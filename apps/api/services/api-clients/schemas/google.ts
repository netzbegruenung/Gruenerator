import { z } from 'zod';

// ── Drive file (/drive/v3/files) ──────────────────────────────────────────────

export const googleDriveFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  size: z.string().nullable().optional(),
  modifiedTime: z.string(),
  parents: z.array(z.string()).nullable().optional(),
  webViewLink: z.string().nullable().optional(),
  /** Nur von `getFile` angefragt: eine Datei im Papierkorb bleibt per Id lesbar. */
  trashed: z.boolean().optional(),
});

export type GoogleDriveFile = z.infer<typeof googleDriveFileSchema>;

// ── File list (/drive/v3/files?q=…) ──────────────────────────────────────────

export const googleDriveFileListResponseSchema = z.object({
  files: z.array(googleDriveFileSchema),
  nextPageToken: z.string().optional(),
});

// ── Docs document (/v1/documents/:docId) ─────────────────────────────────────
// The Docs API returns a deeply nested document structure; we validate only the
// top-level shape and pass through the rest as unknown for flexibility.

// ── Sheets spreadsheet or range (/v4/spreadsheets/:id) ───────────────────────

export const googleSheetsResponseSchema = z.record(z.string(), z.unknown());
