/**
 * Account deletion clears what no FK cascade reaches (#3845, #3850): the
 * sole-owned documents, the user's notebooks in Qdrant with their likes, the
 * user's own likes, the memory and chat-recall vectors in Qdrant, and every
 * Nango connection — a token left behind would keep
 * reading the deleted person's OneDrive/Drive. One failing item never blocks
 * the rest.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const effects: string[] = [];
const purgeSoleOwnedCollaborativeDocuments = vi.fn(async () => {
  effects.push('purge documents');
  return 2;
});
const listAllNotebookIdsOfUser = vi.fn(async () => ['nb-1', 'nb-2']);
const deleteNotebookCollection = vi.fn(async (id: string) => {
  effects.push(`delete notebook ${id}`);
  return { success: true };
});
const deleteLikesForEntity = vi.fn(async (type: string, id: string) => {
  effects.push(`likes ${type} ${id}`);
});
const deleteLikesOfDeletedUser = vi.fn(async (userId: string) => {
  effects.push(`likes of ${userId}`);
});
const deleteCommentsOnItemsOfDeletedUser = vi.fn(async (userId: string) => {
  effects.push(`comments on items of ${userId}`);
});
const deleteFavoritesOfDeletedUser = vi.fn(async (userId: string) => {
  effects.push(`favorites of ${userId}`);
});
const trashAllOwnedRowsOfDeletedUser = vi.fn(async (t: { table: string }) =>
  t.table === 'user_agents' ? ['a-1', 'a-2'] : ['r-1']
);
const reassignSitesBeforeAccountDeletion = vi.fn(async (_userId: string, _tx: unknown) => {
  effects.push('reassign sites');
  return { siteIds: ['s-1'], rooms: ['site-s-1', 'doc-9'] };
});
const handOverArticleDocuments = vi.fn(async (_userId: string, _tx: unknown) => {
  effects.push('hand over documents');
  return [
    { id: 'd-1', heir: 'user-2' },
    { id: 'd-2', heir: null },
  ];
});
const removeCollabIndex = vi.fn(async (_id: string) => {});
const closeCollabRooms = vi.fn(async (ids: string[]) => {
  effects.push(`close rooms ${ids.join(',')}`);
});
const purgeSiteChatThreads = vi.fn(async (ids: string[]) => {
  effects.push(`purge site chats ${ids.join(',')}`);
});
const purgeUserAgent = vi.fn(async (id: string, cutoff: Date | null) => {
  effects.push(`purge agent ${id} ${String(cutoff)}`);
  return true;
});
const purgeTextForm = vi.fn(async (id: string, cutoff: Date | null) => {
  effects.push(`purge recipe ${id} ${String(cutoff)}`);
  return true;
});
const removeAllMemoryVectors = vi.fn(async (userId: string) => {
  effects.push(`memory vectors of ${userId}`);
});
const deleteThreadRecallPointsForUser = vi.fn(async (userId: string) => {
  effects.push(`recall points of ${userId}`);
});
const forgetStartSuggestions = vi.fn(async (_userId: string) => {});
const reportBackgroundError = vi.fn();
const env: Record<string, string | undefined> = {};
const listConnections = vi.fn(async () => ({
  connections: [
    { provider_config_key: 'microsoft', connection_id: 'c-ms' },
    { provider_config_key: 'google', connection_id: 'c-g' },
  ],
}));
const deleteConnection = vi.fn(async (provider: string, id: string) => {
  effects.push(`nango ${provider} ${id}`);
});

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: vi.fn(),
    transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({ tx: true }),
  }),
}));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    listAllNotebookIdsOfUser = listAllNotebookIdsOfUser;
    deleteNotebookCollection = deleteNotebookCollection;
  },
}));
vi.mock('../docs/CollaborativeDocumentService.js', () => ({
  purgeSoleOwnedCollaborativeDocuments,
}));
vi.mock('../entityLikes/EntityLikesService.js', () => ({
  deleteLikesForEntity,
  deleteLikesOfDeletedUser,
}));
vi.mock('../entityComments/entityCommentsCleanup.js', () => ({
  deleteCommentsOnItemsOfDeletedUser,
}));
vi.mock('../entityFavorites/EntityFavoritesService.js', () => ({
  deleteFavoritesOfDeletedUser,
}));
vi.mock('../trash/ownedRowTrash.js', () => ({ trashAllOwnedRowsOfDeletedUser }));
vi.mock('../userAgents/userAgentsRepository.js', () => ({
  purgeUserAgent,
  USER_AGENT_TRASH: { table: 'user_agents', columns: 'id, title' },
}));
vi.mock('./textFormRepository.js', () => ({
  purgeTextForm,
  TEXT_FORM_TRASH: { table: 'user_text_forms', columns: 'id, title, mention' },
}));
vi.mock('../sites/userSiteTrash.js', () => ({
  reassignSitesBeforeAccountDeletion,
  handOverArticleDocuments,
  purgeSiteChatThreads,
}));
vi.mock('../collab/hocuspocusInternal.js', () => ({ closeCollabRooms }));
vi.mock('../docs/collabSearchIndex.js', () => ({ removeCollabIndex }));
vi.mock('../memory/memoryStore.js', () => ({
  qdrantMemoryVectors: { removeAll: removeAllMemoryVectors },
}));
vi.mock('../chat/threadRecallEmbeddingService.js', () => ({ deleteThreadRecallPointsForUser }));
vi.mock('../../utils/reportBackgroundError.js', () => ({ reportBackgroundError }));
vi.mock('../startSuggestions/cache.js', () => ({ forgetStartSuggestions }));
const removeUserOriginals = vi.fn(async () => undefined);
vi.mock('../document-services/documentOriginals.js', () => ({ removeUserOriginals }));
const deleteAudioOfUser = vi.fn(async () => undefined);
vi.mock('../meetings/meetingAudio.js', () => ({ deleteAudioOfUser }));
const deleteMailFilesOfUser = vi.fn(async () => undefined);
vi.mock('../mailInbox/mailTrash.js', () => ({ deleteMailFilesOfUser }));
vi.mock('../../config/env.js', () => ({ env }));
vi.mock('../../config/nango.js', () => ({
  getNango: () => ({ listConnections, deleteConnection }),
  HIDDEN_NANGO_PROVIDERS: new Set(),
  NANGO_PROVIDERS: {},
}));

const { cleanUpBeforeProfileDelete } = await import('./accountDeletionCleanup.js');

beforeEach(() => {
  effects.length = 0;
  vi.clearAllMocks();
  env.NANGO_SECRET_KEY = 'secret';
});

describe('cleanUpBeforeProfileDelete', () => {
  it('removes documents, every notebook with its likes, then the user’s likes', async () => {
    await cleanUpBeforeProfileDelete('user-1');

    expect(listAllNotebookIdsOfUser).toHaveBeenCalledWith('user-1');
    // Websites and the hand-over come before any document is removed.
    expect(effects).toEqual([
      'reassign sites',
      'hand over documents',
      'close rooms site-s-1,doc-9',
      'purge site chats s-1',
      'close rooms d-1,d-2',
      'close rooms d-2',
      'purge documents',
      'delete notebook nb-1',
      'likes notebook nb-1',
      'delete notebook nb-2',
      'likes notebook nb-2',
      'memory vectors of user-1',
      'recall points of user-1',
      'purge agent a-1 null',
      'purge agent a-2 null',
      'purge recipe r-1 null',
      'likes of user-1',
      'comments on items of user-1',
      'favorites of user-1',
      'nango microsoft c-ms',
      'nango google c-g',
    ]);
    expect(listConnections).toHaveBeenCalledWith({ userId: 'user-1' });
  });

  it('trashes and purges every agent and recipe of the user, trashed ones included', async () => {
    await cleanUpBeforeProfileDelete('user-1');

    expect(trashAllOwnedRowsOfDeletedUser).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'user_agents' }),
      'user-1'
    );
    expect(trashAllOwnedRowsOfDeletedUser).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'user_text_forms' }),
      'user-1'
    );
  });

  it('hands sites over inside a transaction and closes the rooms of purged ones', async () => {
    await cleanUpBeforeProfileDelete('user-1');

    expect(reassignSitesBeforeAccountDeletion).toHaveBeenCalledWith('user-1', { tx: true });
    expect(handOverArticleDocuments).toHaveBeenCalledWith('user-1', { tx: true });
    expect(closeCollabRooms).toHaveBeenCalledWith(['site-s-1', 'doc-9']);
    expect(closeCollabRooms).toHaveBeenCalledWith(['d-1', 'd-2'], 'user-1');
    // No owner left: the share link is gone, so its guests go too.
    expect(closeCollabRooms).toHaveBeenCalledWith(['d-2']);
    expect(removeCollabIndex).toHaveBeenCalledWith('d-1');
    expect(removeCollabIndex).toHaveBeenCalledWith('d-2');
    expect(purgeSiteChatThreads).toHaveBeenCalledWith(['s-1']);
  });

  it('lets a failed site handover stop the account deletion', async () => {
    reassignSitesBeforeAccountDeletion.mockRejectedValueOnce(new Error('pg down'));

    await expect(cleanUpBeforeProfileDelete('user-1')).rejects.toThrow('pg down');
    expect(effects).toEqual([]);
  });

  it('goes on when the chats of purged sites cannot be removed, and reports it', async () => {
    purgeSiteChatThreads.mockRejectedValueOnce(new Error('pg down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(effects).toContain('purge documents');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'pg down' }),
      expect.objectContaining({ job: 'account-deletion', store: 'site_chat_threads' })
    );
  });

  it('purges the other agents and the recipes when one agent purge fails, and reports it', async () => {
    purgeUserAgent.mockRejectedValueOnce(new Error('pg down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(effects).toContain('purge agent a-2 null');
    expect(effects).toContain('purge recipe r-1 null');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'pg down' }),
      expect.objectContaining({ job: 'account-deletion', kind: 'user_agents', id: 'a-1' })
    );
  });

  it('still purges the recipes when the agents cannot be listed', async () => {
    trashAllOwnedRowsOfDeletedUser.mockRejectedValueOnce(new Error('pg down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(purgeUserAgent).not.toHaveBeenCalled();
    expect(effects).toContain('purge recipe r-1 null');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'pg down' }),
      expect.objectContaining({ job: 'account-deletion', store: 'user_agents' })
    );
  });

  it('keeps a notebook’s likes when the notebook itself could not be deleted', async () => {
    deleteNotebookCollection.mockRejectedValueOnce(new Error('qdrant down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(effects).not.toContain('likes notebook nb-1');
    expect(effects).toContain('delete notebook nb-2');
    expect(effects).toContain('likes of user-1');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ job: 'account-deletion', kind: 'notebook', id: 'nb-1' })
    );
  });

  it('still clears the likes when Qdrant cannot list the notebooks', async () => {
    listAllNotebookIdsOfUser.mockRejectedValueOnce(new Error('qdrant down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(deleteNotebookCollection).not.toHaveBeenCalled();
    expect(effects).toContain('likes of user-1');
  });

  it('still reaches Nango when the favorites cannot be cleared, and reports it', async () => {
    deleteFavoritesOfDeletedUser.mockRejectedValueOnce(new Error('pg down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(deleteFavoritesOfDeletedUser).toHaveBeenCalledWith('user-1');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'pg down' }),
      expect.objectContaining({ job: 'account-deletion', store: 'entity_favorites' })
    );
    expect(effects).toContain('nango google c-g');
  });

  it('deletes the remaining connections when one Nango delete fails, and reports it', async () => {
    deleteConnection.mockRejectedValueOnce(new Error('nango 500'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(effects).toContain('nango google c-g');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(AggregateError),
      expect.objectContaining({ job: 'account-deletion', store: 'nango' })
    );
  });

  it('reports a Nango outage instead of treating it as "nothing connected"', async () => {
    listConnections.mockRejectedValueOnce(new Error('nango down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'nango down' }),
      expect.objectContaining({ store: 'nango' })
    );
    expect(effects).toContain('likes of user-1');
  });

  it('skips Nango on an instance without it', async () => {
    env.NANGO_SECRET_KEY = undefined;

    await cleanUpBeforeProfileDelete('user-1');

    expect(listConnections).not.toHaveBeenCalled();
  });

  it('removes the kept upload originals of the person', async () => {
    await cleanUpBeforeProfileDelete('user-1');
    expect(removeUserOriginals).toHaveBeenCalledWith('user-1');
    expect(deleteAudioOfUser).toHaveBeenCalledWith('user-1');
    expect(deleteMailFilesOfUser).toHaveBeenCalledWith('user-1');
  });

  it('reports a failing originals cleanup and still finishes', async () => {
    removeUserOriginals.mockRejectedValueOnce(new Error('eacces'));
    await cleanUpBeforeProfileDelete('user-1');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ job: 'account-deletion', store: 'document_originals' })
    );
  });

  it('reports mail files it could not remove and still finishes', async () => {
    deleteMailFilesOfUser.mockRejectedValueOnce(new Error('eacces'));
    await cleanUpBeforeProfileDelete('user-1');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ job: 'account-deletion', store: 'mail_inbox_files' })
    );
    expect(effects).toContain('nango google c-g');
  });

  it("drops the cached start suggestions, which quote the person's chats", async () => {
    await cleanUpBeforeProfileDelete('user-1');

    expect(forgetStartSuggestions).toHaveBeenCalledWith('user-1');
  });

  it('clears the chat-recall points when the memory vectors fail, and reports both', async () => {
    removeAllMemoryVectors.mockRejectedValueOnce(new Error('qdrant down'));
    deleteThreadRecallPointsForUser.mockRejectedValueOnce(new Error('qdrant down'));

    await cleanUpBeforeProfileDelete('user-1');

    expect(deleteThreadRecallPointsForUser).toHaveBeenCalledWith('user-1');
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'qdrant down' }),
      expect.objectContaining({ job: 'account-deletion', store: 'user_memories' })
    );
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'qdrant down' }),
      expect.objectContaining({ job: 'account-deletion', store: 'chat_thread_recall' })
    );
    expect(effects).toContain('purge agent a-1 null');
    expect(effects).toContain('nango google c-g');
  });
});
