import { docImportResponseSchema, docsErrorSchema } from '@gruenerator/contracts';

import type { useDocsAdapter } from '@gruenerator/docs';

type DocsAdapter = ReturnType<typeof useDocsAdapter>;

/** Endungen, die der Server als Dokument einliest (`routes/docs/importController.ts`). */
export const DOCUMENT_IMPORT_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.doc',
  '.odt',
  '.pptx',
  '.txt',
  '.md',
  '.markdown',
] as const;

async function documentIdFrom(response: Response): Promise<string> {
  if (!response.ok) {
    const errParsed = docsErrorSchema.safeParse(
      await response.json().catch(() => ({ error: 'Import fehlgeschlagen' }))
    );
    throw new Error(errParsed.success ? errParsed.data.error : `HTTP ${response.status}`);
  }
  return docImportResponseSchema.parse(await response.json()).documentId;
}

/** Lädt eine Datei hoch; der Server liest den Text (PDF/Office per OCR) und legt ein Dokument an. */
export async function importDocumentFile(adapter: DocsAdapter, file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await adapter.fetch(`${adapter.getApiBaseUrl()}/docs/from-import`, {
    method: 'POST',
    body: formData,
  });
  return documentIdFrom(response);
}

/** Wie `importDocumentFile`, die Datei holt der Server aus einem Wolke-Ordner. */
export async function importDocumentFromWolke(
  adapter: DocsAdapter,
  source: { shareLinkId: string; filePath: string; fileName: string }
): Promise<string> {
  const response = await adapter.fetch(`${adapter.getApiBaseUrl()}/docs/from-wolke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(source),
  });
  return documentIdFrom(response);
}
