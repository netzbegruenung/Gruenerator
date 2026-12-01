import { webAppDocsAdapter } from './docsAdapter';

const GENERIC_ERROR = 'Das PDF konnte nicht geöffnet werden.';
const GONE = 'Die Datei ist nicht mehr gespeichert. Lade das PDF im Office neu hoch.';

export class OpenPdfError extends Error {}

async function readId(response: Response): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  if (data && typeof data === 'object' && 'id' in data && typeof data.id === 'string') {
    return data.id;
  }
  throw new OpenPdfError(GENERIC_ERROR);
}

/**
 * Creates a PDF-Editor document from a chat PDF attachment and returns its id:
 * the live bytes are uploaded; after a reload the server's kept copy of the
 * thread's attachment is used.
 */
export async function createPdfDocumentFromChat(args: {
  name: string;
  bytes: Blob | null;
  threadId: string | null;
}): Promise<string> {
  const base = webAppDocsAdapter.getApiBaseUrl();
  let response: Response;
  if (args.bytes) {
    const body = new FormData();
    body.append('file', args.bytes, args.name);
    response = await webAppDocsAdapter.fetch(`${base}/pdf-documents`, { method: 'POST', body });
  } else if (args.threadId) {
    response = await webAppDocsAdapter.fetch(`${base}/pdf-documents/from-chat-attachment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threadId: args.threadId, name: args.name }),
    });
  } else {
    throw new OpenPdfError(GONE);
  }
  if (response.status === 404) throw new OpenPdfError(GONE);
  if (!response.ok) throw new OpenPdfError(GENERIC_ERROR);
  return readId(response);
}

export function openPdfErrorMessage(error: unknown): string {
  return error instanceof OpenPdfError ? error.message : GENERIC_ERROR;
}
