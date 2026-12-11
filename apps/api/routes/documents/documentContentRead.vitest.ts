import { describe, expect, it, vi } from 'vitest';

import { readDocumentContent, type DocumentContentReadDeps } from './documentContentRead.js';

import type { DocumentRecord } from '../../services/document-services/PostgresDocumentService/types.js';

const OWNER = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const STRANGER = '33333333-3333-4333-8333-333333333333';
const DOC = 'a0000000-0000-4000-8000-000000000001';

const record = {
  id: DOC,
  user_id: OWNER,
  title: 'Präsentation.pdf',
  filename: 'Präsentation.pdf',
  page_count: 3,
  status: 'completed',
  vector_count: 4,
  source_type: 'manual',
  created_at: '2026-12-10T10:00:00.000Z',
} as unknown as DocumentRecord;

function makeDeps(readers: string[]): DocumentContentReadDeps {
  return {
    authorize: vi.fn(async (userId: string, ids: string[]) => ({
      documentIds: readers.includes(userId) ? ids : [],
    })),
    ownerOf: vi.fn(async () => OWNER),
    getDocument: vi.fn(async (id: string, ownerId: string) =>
      id === DOC && ownerId === OWNER ? record : null
    ),
    getFullText: vi.fn(async (ownerId: string) =>
      ownerId === OWNER ? { success: true, fullText: 'Inhalt' } : { success: false }
    ),
    onFullTextError: vi.fn(),
  };
}

describe('readDocumentContent', () => {
  it('gives the owner the document with its text', async () => {
    const result = await readDocumentContent(OWNER, DOC, makeDeps([OWNER]));
    expect(result).toMatchObject({ id: DOC, title: 'Präsentation.pdf', ocr_text: 'Inhalt' });
  });

  it('flags a kept PDF original for the PDF-Editor', async () => {
    const deps = makeDeps([OWNER]);
    expect((await readDocumentContent(OWNER, DOC, deps))?.has_pdf_original).toBe(false);
    deps.getDocument = vi.fn(async () => ({ ...record, file_path: `${OWNER}/${DOC}.pdf` }));
    expect((await readDocumentContent(OWNER, DOC, deps))?.has_pdf_original).toBe(true);
  });

  it('flags any kept original for download, a PDF only for the PDF-Editor', async () => {
    const deps = makeDeps([OWNER]);
    deps.getDocument = vi.fn(async () => ({
      ...record,
      filename: 'Haushalt.xlsx',
      file_path: `${OWNER}/${DOC}.xlsx`,
    }));
    const result = await readDocumentContent(OWNER, DOC, deps);
    expect(result?.has_original).toBe(true);
    expect(result?.has_pdf_original).toBe(false);
  });

  it('gives a project member the text stored under the owner', async () => {
    const deps = makeDeps([OWNER, MEMBER]);
    const result = await readDocumentContent(MEMBER, DOC, deps);
    expect(result?.ocr_text).toBe('Inhalt');
    expect(deps.getDocument).toHaveBeenCalledWith(DOC, OWNER);
    expect(deps.getFullText).toHaveBeenCalledWith(OWNER, DOC);
  });

  it('answers null for someone who may not read it, without loading anything', async () => {
    const deps = makeDeps([OWNER, MEMBER]);
    expect(await readDocumentContent(STRANGER, DOC, deps)).toBeNull();
    expect(deps.ownerOf).not.toHaveBeenCalled();
    expect(deps.getFullText).not.toHaveBeenCalled();
  });

  it('answers null when the document is gone', async () => {
    const deps = { ...makeDeps([OWNER]), ownerOf: vi.fn(async () => null) };
    expect(await readDocumentContent(OWNER, DOC, deps)).toBeNull();
  });

  it('degrades to empty text when Qdrant fails', async () => {
    const deps = {
      ...makeDeps([OWNER]),
      getFullText: vi.fn(async () => {
        throw new Error('qdrant down');
      }),
    };
    const result = await readDocumentContent(OWNER, DOC, deps);
    expect(result?.ocr_text).toBe('');
    expect(deps.onFullTextError).toHaveBeenCalled();
  });
});
