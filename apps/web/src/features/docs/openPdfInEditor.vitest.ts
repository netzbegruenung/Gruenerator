import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('./docsAdapter', () => ({
  webAppDocsAdapter: { fetch: fetchMock, getApiBaseUrl: () => '/api' },
}));

import { createPdfDocumentFromChat, openPdfErrorMessage } from './openPdfInEditor';

const ok = (id: string) => new Response(JSON.stringify({ id }), { status: 201 });

describe('createPdfDocumentFromChat', () => {
  beforeEach(() => fetchMock.mockReset());

  it('uploads live bytes as multipart', async () => {
    fetchMock.mockResolvedValue(ok('d1'));
    const id = await createPdfDocumentFromChat({
      name: 'A.pdf',
      bytes: new Blob(['%PDF-'], { type: 'application/pdf' }),
      threadId: 't',
    });
    expect(id).toBe('d1');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/pdf-documents');
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('asks for the kept copy without bytes', async () => {
    fetchMock.mockResolvedValue(ok('d2'));
    await createPdfDocumentFromChat({ name: 'A.pdf', bytes: null, threadId: 't' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/pdf-documents/from-chat-attachment');
    expect(JSON.parse(init.body)).toEqual({ threadId: 't', name: 'A.pdf' });
  });

  it('maps 404 to the re-upload hint and other failures to the generic text', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404 }));
    const gone = await createPdfDocumentFromChat({
      name: 'A.pdf',
      bytes: null,
      threadId: 't',
    }).catch((e: unknown) => e);
    expect(openPdfErrorMessage(gone)).toBe(
      'Die Datei ist nicht mehr gespeichert. Lade das PDF im Workplace neu hoch.'
    );
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    const failed = await createPdfDocumentFromChat({
      name: 'A.pdf',
      bytes: null,
      threadId: 't',
    }).catch((e: unknown) => e);
    expect(openPdfErrorMessage(failed)).toBe('Das PDF konnte nicht geöffnet werden.');
  });
});
