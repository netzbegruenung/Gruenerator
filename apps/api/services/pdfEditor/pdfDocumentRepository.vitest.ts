import { gunzipSync } from 'zlib';

import { PDF_YDOC_KEYS } from '@gruenerator/contracts/pdf-editor-ydoc';
import * as Y from 'yjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { transaction, query, writeSource, removeSource, removeDocumentFiles } = vi.hoisted(() => ({
  transaction: vi.fn(),
  query: vi.fn(),
  writeSource: vi.fn(async () => undefined),
  removeSource: vi.fn(async () => undefined),
  removeDocumentFiles: vi.fn(async () => undefined),
}));
vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ transaction, query }),
}));
vi.mock('./pdfStorage.js', () => ({ writeSource, removeSource, removeDocumentFiles }));

import {
  addSource,
  createPdfDocument,
  getPdfDocument,
  getPublicPdfDocument,
} from './pdfDocumentRepository.js';

const source = { id: 'src1', filename: 'a.pdf', pageCount: 1, fileSize: 10 };
const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const edits = {
  pages: [{ id: PAGE_ID, source: 'src1', sourcePage: 0, rotation: 0 }],
  items: [],
  fields: [],
  fieldStates: {},
  signatures: [],
} as never;

function fakeClient(failOn: string | null = null) {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    client: {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        if (failOn && sql.includes(failOn)) throw new Error('boom');
        return {
          rows:
            sql.includes('INSERT INTO collaborative_documents\n') || sql.includes('RETURNING id')
              ? [{ id: 'doc-1' }]
              : [],
        };
      }),
    },
  };
}

beforeEach(() => {
  for (const m of [transaction, query, writeSource, removeSource, removeDocumentFiles])
    m.mockClear();
});

describe('createPdfDocument', () => {
  it('writes document, file row, init and bytes inside one transaction', async () => {
    const { client, calls } = fakeClient();
    transaction.mockImplementation(async (cb: (c: unknown) => unknown) => cb(client));

    const res = await createPdfDocument({
      userId: 'u1',
      title: 'T',
      source,
      bytes: Buffer.from('pdf'),
      edits,
    });

    expect(res).toEqual({ id: 'doc-1' });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(writeSource).toHaveBeenCalledWith('doc-1', 'src1', Buffer.from('pdf'));
    expect(calls[0].sql).toContain('INSERT INTO collaborative_documents');
    expect(calls[0].params.slice(0, 3)).toEqual(['T', 'u1', 'pdf']);
    expect(calls[1].sql).toContain('INSERT INTO pdf_document_files');
    expect(JSON.parse(calls[1].params[1] as string)).toEqual([source]);
    expect(calls[2].sql).toContain('INSERT INTO collaborative_documents_init');
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, gunzipSync(calls[2].params[1] as Buffer));
    expect(ydoc.getArray(PDF_YDOC_KEYS.pages).length).toBe(1);
    expect(removeDocumentFiles).not.toHaveBeenCalled();
  });

  it('removes the files and rethrows when a later statement fails', async () => {
    const { client } = fakeClient('collaborative_documents_init');
    transaction.mockImplementation(async (cb: (c: unknown) => unknown) => cb(client));

    await expect(
      createPdfDocument({ userId: 'u1', title: 'T', source, bytes: Buffer.from('pdf'), edits })
    ).rejects.toThrow('boom');
    expect(removeDocumentFiles).toHaveBeenCalledWith('doc-1');
  });

  it('does not touch disk when the document insert fails', async () => {
    const { client } = fakeClient('INSERT INTO collaborative_documents');
    transaction.mockImplementation(async (cb: (c: unknown) => unknown) => cb(client));

    await expect(
      createPdfDocument({ userId: 'u1', title: 'T', source, bytes: Buffer.from('pdf'), edits })
    ).rejects.toThrow('boom');
    expect(writeSource).not.toHaveBeenCalled();
    expect(removeDocumentFiles).not.toHaveBeenCalled();
  });
});

describe('getPdfDocument', () => {
  it('filters the trash state in the statement', async () => {
    query.mockResolvedValue([{ id: 'doc-1', title: 'T' }]);
    expect(await getPdfDocument('doc-1')).toEqual({ id: 'doc-1', title: 'T' });
    const sql = query.mock.calls[0][0] as string;
    expect(sql).toContain('d.deleted_at IS NULL AND d.is_deleted = false');
  });

  it('returns null when nothing matches', async () => {
    query.mockResolvedValue([]);
    expect(await getPdfDocument('x')).toBeNull();
  });
});

describe('getPublicPdfDocument', () => {
  it('decides pdf, public and not-trashed in one statement and selects no owner data', async () => {
    query.mockResolvedValue([]);
    expect(await getPublicPdfDocument(PAGE_ID)).toBeNull();
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain("d.document_subtype = 'pdf'");
    expect(sql).toContain("(d.is_public = true OR d.share_mode = 'public')");
    expect(sql).toContain('d.deleted_at IS NULL AND d.is_deleted = false');
    expect(sql).not.toMatch(/created_by|permissions/);
  });

  it('returns the row when found', async () => {
    query.mockResolvedValue([{ id: PAGE_ID, title: 'T', sources: [source] }]);
    expect(await getPublicPdfDocument(PAGE_ID)).toEqual({
      id: PAGE_ID,
      title: 'T',
      sources: [source],
    });
  });
});

describe('addSource', () => {
  it('appends below the limit', async () => {
    query.mockResolvedValue([{ document_id: 'doc-1' }]);
    expect(await addSource('doc-1', source, Buffer.from('b'))).toBe('ok');
    expect(writeSource).toHaveBeenCalledWith('doc-1', 'src1', Buffer.from('b'));
    expect(query.mock.calls[0][1]).toEqual(['doc-1', JSON.stringify([source]), 10]);
  });

  it('reports limit and removes the written file when nothing was updated', async () => {
    query.mockResolvedValue([]);
    expect(await addSource('doc-1', source, Buffer.from('b'))).toBe('limit');
    expect(removeSource).toHaveBeenCalledWith('doc-1', 'src1');
  });
});
