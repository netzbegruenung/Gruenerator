/**
 * Einzelnen Chat-Anhang löschen: fremde oder fehlende Zeile → false ohne
 * Qdrant-Aufruf; eingebettete Anhänge verlieren auch ihre Chunks.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const returning = vi.fn(async (): Promise<unknown[]> => []);

let listed: Record<string, unknown>[] = [];
vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => ({
    delete: () => ({ where: () => ({ returning }) }),
    select: () => ({
      from: () => ({ leftJoin: () => ({ where: () => ({ orderBy: async () => listed }) }) }),
    }),
  }),
}));

const deleteAttachmentVectors = vi.fn(async () => undefined);
vi.mock('../../routes/chat/services/attachmentPersistenceService.js', () => ({
  deleteAttachmentVectors,
}));

const { deleteChatAttachment, listChatAttachments } = await import('./chatAttachments.js');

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

describe('listChatAttachments', () => {
  it('nennt den Titel einer fremden Chat-Kopie nicht, die Datei aber schon', async () => {
    const row = {
      id: 'att-1',
      name: 'haushalt.pdf',
      mime_type: 'application/pdf',
      size_bytes: 3,
      created_at: null,
      thread_id: 'thread-1',
      thread_title: 'Kopie von Haushalt',
      thread_slug_suffix: 'abc234',
      thread_owner: 'user-2',
      thread_created_via: 'copy',
    };
    listed = [
      row,
      { ...row, id: 'att-2', thread_owner: 'user-1' },
      { ...row, id: 'att-3', thread_created_via: 'ui' },
    ];
    const items = await listChatAttachments('user-1');
    expect(items.map((i) => [i.name, i.threadTitle, i.threadId, i.threadUrl !== null])).toEqual([
      ['haushalt.pdf', null, null, false],
      ['haushalt.pdf', 'Kopie von Haushalt', 'thread-1', true],
      ['haushalt.pdf', 'Kopie von Haushalt', 'thread-1', true],
    ]);
  });
});
