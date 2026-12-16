import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn<(...a: unknown[]) => unknown>();
const addGroupShare = vi.fn<(...a: unknown[]) => unknown>();
const notifyGroupMembers = vi.fn<(...a: unknown[]) => unknown>();

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: (...a: unknown[]) => query(...a) }),
}));
vi.mock('../groups/groupShareWriter.js', () => ({
  addGroupShare: (...a: unknown[]) => addGroupShare(...a),
}));
vi.mock('../notifications/index.js', () => ({
  notifyGroupMembers: (...a: unknown[]) => notifyGroupMembers(...a),
}));

const { shareDocumentToGroup } = await import('./shareDocumentToGroup.js');

const opts = {
  userId: 'u1',
  docId: 'b1',
  docTitle: 'Kampagne',
  groupId: 'g1',
  groupName: 'Klima',
  permissionLevel: 'editor',
};

describe('shareDocumentToGroup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addGroupShare.mockResolvedValue({ created: true });
    notifyGroupMembers.mockResolvedValue(undefined);
  });

  it('links a board to /boards and calls it a board', async () => {
    query.mockResolvedValue([{ created_by: 'u1', document_subtype: 'boards' }]);
    const out = await shareDocumentToGroup(opts);
    expect(out.url).toBe('/boards/b1');
    expect(out.message).toContain('Board **„Kampagne"**');
    await vi.waitFor(() => expect(notifyGroupMembers).toHaveBeenCalled());
    expect(notifyGroupMembers).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Board geteilt', actionUrl: '/boards/b1' })
    );
  });

  it('keeps the document wording for a document', async () => {
    query.mockResolvedValue([{ created_by: 'u1', document_subtype: 'docs' }]);
    const out = await shareDocumentToGroup(opts);
    expect(out.message).toContain('Dokument **„Kampagne"**');
  });

  it('refuses a board shared by someone else', async () => {
    query.mockResolvedValue([{ created_by: 'u2', document_subtype: 'boards' }]);
    await expect(shareDocumentToGroup(opts)).rejects.toThrow('Boards teilen');
    expect(addGroupShare).not.toHaveBeenCalled();
  });
});
