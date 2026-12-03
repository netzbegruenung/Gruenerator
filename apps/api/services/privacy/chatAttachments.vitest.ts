/**
 * Einzelnen Chat-Anhang löschen: fremde oder fehlende Zeile → false ohne
 * Qdrant-Aufruf; eingebettete Anhänge verlieren auch ihre Chunks.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const returning = vi.fn(async (): Promise<unknown[]> => []);

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => ({ delete: () => ({ where: () => ({ returning }) }) }),
}));

const deleteAttachmentVectors = vi.fn(async () => undefined);
vi.mock('../../routes/chat/services/attachmentPersistenceService.js', () => ({
  deleteAttachmentVectors,
}));

const { deleteChatAttachment } = await import('./chatAttachments.js');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('deleteChatAttachment', () => {
  it('meldet false, wenn die Zeile nicht der Person gehört', async () => {
    returning.mockResolvedValueOnce([]);
    expect(await deleteChatAttachment('user-1', 'att-1')).toBe(false);
    expect(deleteAttachmentVectors).not.toHaveBeenCalled();
  });

  it('räumt die Chunks eines eingebetteten Anhangs mit ab', async () => {
    returning.mockResolvedValueOnce([{ thread_id: 'thread-1', document_id: 'doc-1' }]);
    expect(await deleteChatAttachment('user-1', 'att-1')).toBe(true);
    expect(deleteAttachmentVectors).toHaveBeenCalledWith('thread-1', [
      { documentId: 'doc-1', userId: 'user-1' },
    ]);
  });

  it('ruft Qdrant nicht für Anhänge ohne Chunks', async () => {
    returning.mockResolvedValueOnce([{ thread_id: 'thread-1', document_id: null }]);
    expect(await deleteChatAttachment('user-1', 'att-1')).toBe(true);
    expect(deleteAttachmentVectors).not.toHaveBeenCalled();
  });
});
