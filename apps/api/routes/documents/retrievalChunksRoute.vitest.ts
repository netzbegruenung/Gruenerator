/**
 * Transportweg der Dokument-ID zum Chunk-Abruf, auf Routing-Ebene: eine
 * URL-förmige ID überlebt den PFAD nicht — der Reverse-Proxy dekodiert %2F
 * und merged Slashes, bevor Express routet (beta, 03.09.2026: kodiert
 * gesendet, `https:/…` kam an, Express-404 vor jedem Handler). Deshalb gibt
 * es `GET /chunks?documentId=…` als Query-Transport neben `GET /:id/chunks`.
 */
import express from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDocumentChunks = vi.fn();
const getSystemDocumentFullTextByUrl = vi.fn();
const getDocumentById = vi.fn();

vi.mock('../../services/document-services/DocumentSearchService/index.js', () => ({
  DocumentSearchService: class {
    getDocumentChunks = getDocumentChunks;
    getSystemDocumentFullTextByUrl = getSystemDocumentFullTextByUrl;
  },
}));
vi.mock('../../services/document-services/PostgresDocumentService/index.js', () => ({
  getPostgresDocumentService: () => ({ getDocumentById }),
}));
const dbQuery = vi.fn();
const checkNotebookAccess = vi.fn();
const isDocumentInCollection = vi.fn();

vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    isDocumentInCollection = isDocumentInCollection;
    getNotebookCollection = vi.fn(async () => ({ name: 'NRW-Programm' }));
  },
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: dbQuery }),
}));
vi.mock('../../services/notebook/notebookAccess.js', () => ({ checkNotebookAccess }));
vi.mock('./helpers.js', () => ({ enrichDocumentWithPreview: vi.fn() }));
const findSystemPdfSource = vi.fn();
vi.mock('../../services/notebook/systemOriginals.js', () => ({
  findSystemPdfSource,
  loadSystemOriginal: vi.fn(),
}));

async function startApp(): Promise<{ base: string; close: () => void }> {
  const { default: router } = await import('./retrievalController.js');
  const app = express();
  app.use((req, _res, next) => {
    (req as { user?: { id: string } }).user = { id: 'user-1' };
    next();
  });
  app.use('/api/documents', router);
  return new Promise((resolve) => {
    const srv = app.listen(0, () => {
      const { port } = srv.address() as { port: number };
      resolve({ base: `http://127.0.0.1:${port}`, close: () => void srv.close() });
    });
  });
}

beforeEach(() => {
  getDocumentChunks.mockReset().mockResolvedValue({
    success: true,
    chunks: [{ index: 0, text: 'Text', tokens: 3, pageNumber: null }],
    chunkCount: 1,
  });
  getSystemDocumentFullTextByUrl.mockReset().mockResolvedValue({
    success: false,
    fullText: '',
    chunkCount: 0,
    error: 'Document not found',
  });
  getDocumentById.mockReset().mockResolvedValue(null);
  dbQuery
    .mockReset()
    .mockResolvedValue([{ user_id: 'owner-1', title: 'Entwurf', source_url: null }]);
  checkNotebookAccess.mockReset().mockResolvedValue({ exists: true, canRead: true });
  isDocumentInCollection.mockReset().mockResolvedValue(true);
  findSystemPdfSource.mockReset().mockResolvedValue(null);
});

describe('GET /api/documents/chunks — Query-Transport', () => {
  it('liest die documentId aus dem Query-String', async () => {
    const url = 'https://kommunalwiki.boell.de/index.php/Zusammenarbeit_im_Team';
    const { base, close } = await startApp();
    try {
      const res = await fetch(
        `${base}/api/documents/chunks?documentId=${encodeURIComponent(url)}&collectionId=kommunalwiki-system`
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { success: boolean; document_id: string };
      expect(body.success).toBe(true);
      expect(body.document_id).toBe(url);
      expect(getDocumentChunks).toHaveBeenCalledWith('user-1', url, {
        qdrantCollection: 'kommunalwiki_documents',
      });
    } finally {
      close();
    }
  });

  it('antwortet 400 ohne documentId', async () => {
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/chunks?collectionId=kommunalwiki-system`);
      expect(res.status).toBe(400);
    } finally {
      close();
    }
  });

  it('bedient den bisherigen Pfad-Transport unverändert', async () => {
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks?collectionId=grundsatz-system`);
      expect(res.status).toBe(200);
      expect(getDocumentChunks).toHaveBeenCalledWith('user-1', 'doc-1', {
        qdrantCollection: 'grundsatz_documents',
      });
    } finally {
      close();
    }
  });
});

describe('GET /api/documents/:id/chunks — Quellen geteilter Notebooks', () => {
  it('liest die eigene Quelle mit der eigenen Nutzer-ID', async () => {
    dbQuery.mockResolvedValue([{ user_id: 'user-1', title: 'Eigenes', source_url: null }]);
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks`);
      expect(res.status).toBe(200);
      expect(((await res.json()) as { document_title: string }).document_title).toBe('Eigenes');
      expect(getDocumentChunks).toHaveBeenCalledWith('user-1', 'doc-1', undefined);
    } finally {
      close();
    }
  });

  it('liest die fremde Quelle eines lesbaren Notebooks mit der Eigentümer-ID', async () => {
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks?collectionId=nb-1`);
      expect(res.status).toBe(200);
      expect(checkNotebookAccess).toHaveBeenCalledWith('nb-1', 'user-1');
      expect(isDocumentInCollection).toHaveBeenCalledWith('nb-1', 'doc-1');
      expect(getDocumentChunks).toHaveBeenCalledWith('owner-1', 'doc-1', undefined);
    } finally {
      close();
    }
  });

  it('antwortet 404 ohne Lesezugriff auf das Notebook', async () => {
    checkNotebookAccess.mockResolvedValue({ exists: true, canRead: false });
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks?collectionId=nb-1`);
      expect(res.status).toBe(404);
      expect(getDocumentChunks).not.toHaveBeenCalled();
    } finally {
      close();
    }
  });

  it('antwortet 404, wenn die Quelle nicht im Notebook liegt', async () => {
    isDocumentInCollection.mockResolvedValue(false);
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks?collectionId=nb-1`);
      expect(res.status).toBe(404);
      expect(getDocumentChunks).not.toHaveBeenCalled();
    } finally {
      close();
    }
  });

  it('antwortet 404 für eine fremde Quelle ohne Notebook', async () => {
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks`);
      expect(res.status).toBe(404);
      expect(getDocumentChunks).not.toHaveBeenCalled();
    } finally {
      close();
    }
  });
});

describe('GET /api/documents/:id/chunks — gespeichertes Original', () => {
  it('meldet ein gespeichertes Original samt Dateiart', async () => {
    dbQuery.mockResolvedValue([
      {
        user_id: 'user-1',
        title: 'Antrag',
        source_url: null,
        file_path: 'user-1/doc-1.pdf',
        filename: 'Antrag.pdf',
        metadata: { mimetype: 'application/pdf' },
      },
    ]);
    const { base, close } = await startApp();
    try {
      const body = (await (await fetch(`${base}/api/documents/doc-1/chunks`)).json()) as {
        has_original: boolean;
        original_mimetype: string | null;
      };
      expect(body.has_original).toBe(true);
      expect(body.original_mimetype).toBe('application/pdf');
    } finally {
      close();
    }
  });

  it('meldet kein Original ohne gespeicherte Datei', async () => {
    dbQuery.mockResolvedValue([{ user_id: 'user-1', title: 'Antrag', source_url: null }]);
    const { base, close } = await startApp();
    try {
      const body = (await (await fetch(`${base}/api/documents/doc-1/chunks`)).json()) as {
        has_original: boolean;
      };
      expect(body.has_original).toBe(false);
    } finally {
      close();
    }
  });

  it('meldet für ein Systemdokument ohne PDF kein Original', async () => {
    const { base, close } = await startApp();
    try {
      const body = (await (
        await fetch(`${base}/api/documents/doc-1/chunks?collectionId=grundsatz-system`)
      ).json()) as { has_original: boolean };
      expect(body.has_original).toBe(false);
      expect(findSystemPdfSource).toHaveBeenCalledWith('grundsatz_documents', 'doc-1');
    } finally {
      close();
    }
  });

  it('meldet ein gescraptes PDF einer Systemsammlung als Original', async () => {
    findSystemPdfSource.mockResolvedValue({ url: 'https://lv.example/a.pdf', fileHash: null });
    const { base, close } = await startApp();
    try {
      const body = (await (
        await fetch(`${base}/api/documents/doc-1/chunks?collectionId=grundsatz-system`)
      ).json()) as { has_original: boolean; original_mimetype: string | null };
      expect(body.has_original).toBe(true);
      expect(body.original_mimetype).toBe('application/pdf');
    } finally {
      close();
    }
  });

  it('liefert die Chunks auch, wenn die PDF-Suche scheitert', async () => {
    findSystemPdfSource.mockRejectedValue(new Error('content qdrant unavailable'));
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks?collectionId=grundsatz-system`);
      expect(res.status).toBe(200);
      expect(((await res.json()) as { has_original: boolean }).has_original).toBe(false);
    } finally {
      close();
    }
  });
});

describe('GET /api/documents/:id/chunks — ganzer Text für die Seitenleiste', () => {
  const twoChunks = {
    success: true,
    chunks: [
      { index: 0, text: 'Erster Absatz.', tokens: 3, pageNumber: null },
      { index: 1, text: 'Zweiter Absatz.', tokens: 3, pageNumber: null },
    ],
    chunkCount: 2,
  };
  type Body = {
    full_text: string;
    chunk_map: Array<{ index: number; charStart: number; charEnd: number }>;
  };

  it('liefert das gespeicherte Original eines Nutzerdokuments samt Chunk-Offsets', async () => {
    getDocumentChunks.mockResolvedValue(twoChunks);
    const original = '# Titel\n\nErster Absatz.\n\nZweiter Absatz.';
    dbQuery.mockImplementation(async (sql: string) =>
      sql.includes('markdown_content')
        ? [{ markdown_content: original }]
        : [{ user_id: 'user-1', title: 'Eigenes', source_url: null }]
    );
    const { base, close } = await startApp();
    try {
      const body = (await (await fetch(`${base}/api/documents/doc-1/chunks`)).json()) as Body;
      expect(body.full_text).toBe(original);
      expect(body.chunk_map[1]).toMatchObject({
        index: 1,
        charStart: original.indexOf('Zweiter'),
        charEnd: original.length,
      });
    } finally {
      close();
    }
  });

  it('verkettet die Chunks, wenn kein Original gespeichert ist', async () => {
    getDocumentChunks.mockResolvedValue(twoChunks);
    const { base, close } = await startApp();
    try {
      const body = (await (
        await fetch(`${base}/api/documents/doc-1/chunks?collectionId=grundsatz-system`)
      ).json()) as Body;
      expect(body.full_text).toBe('Erster Absatz.\n\nZweiter Absatz.');
      expect(body.chunk_map[1]).toMatchObject({ charStart: 16, charEnd: 31 });
    } finally {
      close();
    }
  });

  it('liefert den full_text einer Systemquelle', async () => {
    getDocumentChunks.mockResolvedValue(twoChunks);
    getSystemDocumentFullTextByUrl.mockResolvedValue({
      success: true,
      fullText: 'Erster Absatz.\n\n## Teil 2\n\nZweiter Absatz.',
      chunkCount: 1,
    });
    const { base, close } = await startApp();
    try {
      const body = (await (
        await fetch(`${base}/api/documents/doc-1/chunks?collectionId=grundsatz-system`)
      ).json()) as Body;
      expect(body.full_text).toContain('## Teil 2');
      expect(getSystemDocumentFullTextByUrl).toHaveBeenCalledWith(
        'grundsatz_documents',
        'doc-1',
        undefined
      );
    } finally {
      close();
    }
  });

  it('liefert die Chunks weiter, wenn der Abruf des Originals scheitert', async () => {
    getDocumentChunks.mockResolvedValue(twoChunks);
    getSystemDocumentFullTextByUrl.mockRejectedValue(new Error('content qdrant unavailable'));
    const { base, close } = await startApp();
    try {
      const res = await fetch(`${base}/api/documents/doc-1/chunks?collectionId=grundsatz-system`);
      expect(res.status).toBe(200);
      expect(((await res.json()) as Body).full_text).toBe('Erster Absatz.\n\nZweiter Absatz.');
    } finally {
      close();
    }
  });
});
