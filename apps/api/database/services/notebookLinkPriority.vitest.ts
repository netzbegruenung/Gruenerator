/**
 * Die Priorität einer Quelle hängt am Verknüpfungspunkt Notebook ↔ Datei.
 * `addDocumentsToCollection` upsertet denselben Punkt neu (gleiche Id aus
 * `collectionId_documentId`), und ein Upsert ersetzt den ganzen Payload —
 * ohne Gegenmaßnahme löschte jedes erneute Hinzufügen die Stufe still.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ops = vi.hoisted(() => ({
  scrollDocuments: vi.fn(),
  batchUpsert: vi.fn(),
}));
const setPayload = vi.hoisted(() => vi.fn());

vi.mock('./QdrantService/index.js', () => ({
  getQdrantInstance: () => ({
    init: vi.fn(),
    operations: ops,
    vectorSize: 4,
    collections: { notebook_collection_documents: 'notebook_collection_documents' },
    writeClient: () => ({ setPayload }),
  }),
}));
vi.mock('../../services/document-services/DocumentProcessingService/index.js', () => ({
  triggerPendingDocProcessing: vi.fn(),
}));
vi.mock('../../services/mistral/index.js', () => ({ mistralEmbeddingService: {} }));
vi.mock('./PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { NotebookQdrantHelper } from './NotebookQdrantHelper.js';

describe('notebook link priority', () => {
  beforeEach(() => vi.clearAllMocks());

  it('getCollectionDocuments exposes priority, null when absent', async () => {
    ops.scrollDocuments.mockResolvedValue([
      { id: 1, payload: { document_id: 'a', added_at: 't', added_by: null, priority: 'high' } },
      { id: 2, payload: { document_id: 'b', added_at: 't', added_by: null } },
    ]);
    const docs = await new NotebookQdrantHelper().getCollectionDocuments('n1');
    expect(docs.map((d) => d.priority)).toEqual(['high', null]);
  });

  it('setDocumentPriority patches the link point; normal clears it', async () => {
    const helper = new NotebookQdrantHelper();
    await helper.setDocumentPriority('n1', 'a', 'high');
    await helper.setDocumentPriority('n1', 'a', 'normal');
    const id = helper.generateNumericId('n1_a');
    expect(setPayload).toHaveBeenNthCalledWith(1, 'notebook_collection_documents', {
      payload: { priority: 'high' },
      points: [id],
    });
    expect(setPayload).toHaveBeenNthCalledWith(2, 'notebook_collection_documents', {
      payload: { priority: null },
      points: [id],
    });
  });

  it('addDocumentsToCollection does not clear an existing priority', async () => {
    ops.scrollDocuments.mockResolvedValue([
      { id: 1, payload: { document_id: 'a', added_at: 't', added_by: null, priority: 'high' } },
    ]);
    await new NotebookQdrantHelper().addDocumentsToCollection('n1', ['a', 'b']);
    const points = ops.batchUpsert.mock.calls[0][1] as Array<{
      payload: { document_id: string; priority?: string };
    }>;
    expect(points.find((p) => p.payload.document_id === 'a')?.payload.priority).toBe('high');
    expect(points.find((p) => p.payload.document_id === 'b')?.payload).not.toHaveProperty(
      'priority'
    );
  });
});
