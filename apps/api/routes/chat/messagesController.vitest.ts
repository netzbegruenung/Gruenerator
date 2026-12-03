/**
 * Reload eines Threads: der Antwortmodus einer Notebook-Antwort muss aus der
 * gespeicherten Metadata zurückkommen, sonst fehlt der Modus-Chip nach dem
 * Neuladen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const gets: unknown[] = [];
const deletes: unknown[] = [];
vi.mock('../../utils/keycloak/index.js', () => ({
  createAuthenticatedRouter: () => ({
    get: (_path: string, ...rest: unknown[]) => gets.push(...rest),
    delete: (_path: string, ...rest: unknown[]) => deletes.push(...rest),
  }),
}));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}));
const query = vi.fn();
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
const markGroupAsRead = vi.fn(async () => undefined);
vi.mock('../../services/notifications/NotificationService.js', () => ({ markGroupAsRead }));
const isThreadOwner = vi.fn(async () => true);
vi.mock('./services/threadAccessService.js', () => ({
  canAccessThread: async () => true,
  isThreadOwner,
}));
vi.mock('./services/threadPersistenceService.js', () => ({
  getUser: (req: { user?: unknown }) => req.user,
}));

await import('./messagesController.js');

type Handler = (req: unknown, res: unknown) => Promise<void>;
const handler = gets.at(-1) as Handler;

async function load(toolResults: Record<string, unknown>) {
  query.mockResolvedValueOnce([
    {
      id: 'm1',
      role: 'assistant',
      content: 'Antwort [1]',
      tool_calls: null,
      tool_results: toolResults,
      user_id: null,
      status: 'complete',
      created_at: '2026-09-23T10:00:00Z',
      attachments: [],
    },
  ]);
  let body: unknown;
  const res = {
    status: () => res,
    json: (b: unknown) => {
      body = b;
      return res;
    },
  };
  await handler({ query: { threadId: 't1' }, user: { id: 'u1' } }, res);
  return (body as Array<{ metadata: Record<string, unknown> }>)[0]!.metadata;
}

beforeEach(() => {
  query.mockReset();
});

describe('GET /api/chat-service/messages — notebook answer mode', () => {
  it('passes the persisted answer mode through', async () => {
    const meta = await load({
      type: 'notebook',
      citations: [],
      answerMode: 'praezision',
      answerModeReason: 'guard',
      toolCalls: [{ toolCallId: 'c1', toolName: 'notebook_quellen', args: {}, result: {} }],
    });
    expect(meta.answerMode).toBe('praezision');
    expect(meta.answerModeReason).toBe('guard');
    expect(meta.toolCalls).toHaveLength(1);
  });

  it('drops a value that is not a resolved mode', async () => {
    expect(await load({ type: 'notebook', answerMode: 'auto' })).not.toHaveProperty('answerMode');
    expect(await load({ type: 'notebook' })).not.toHaveProperty('answerMode');
    expect(
      await load({ type: 'notebook', answerMode: 'chat', answerModeReason: 'erraten' })
    ).not.toHaveProperty('answerModeReason');
  });
});

describe('GET /api/chat-service/messages — notebook source tier', () => {
  it('passes documents-first through and drops anything else', async () => {
    expect(await load({ type: 'notebook', sourceTier: 'documents-first' })).toMatchObject({
      sourceTier: 'documents-first',
    });
    expect(await load({ type: 'notebook', sourceTier: 'equal' })).not.toHaveProperty('sourceTier');
    expect(await load({ type: 'notebook', sourceTier: 'turbo' })).not.toHaveProperty('sourceTier');
    expect(await load({ type: 'notebook' })).not.toHaveProperty('sourceTier');
  });
});

describe('GET /api/chat-service/messages — recipe attribution', () => {
  it('passes the recipes a turn used through, so „Rezept: …" survives a reload', async () => {
    const recipesUsed = [
      { mention: 'leichte-sprache', title: 'Leichte Sprache', source: 'system' },
      { mention: 'mein-stil', title: 'Mein Stil', source: 'user', id: 'r-1' },
    ];
    expect((await load({ intent: 'direct', recipesUsed })).recipesUsed).toEqual(recipesUsed);
  });

  it('drops an empty list and malformed entries', async () => {
    expect(await load({ intent: 'direct', recipesUsed: [] })).not.toHaveProperty('recipesUsed');
    expect(await load({ intent: 'direct', recipesUsed: [{ title: 7 }] })).not.toHaveProperty(
      'recipesUsed'
    );
    expect(await load({ intent: 'direct' })).not.toHaveProperty('recipesUsed');
  });
});

describe('GET /api/chat-service/messages — attachment preview', () => {
  it('strips the page markers a PDF attachment carries for the model', async () => {
    query.mockResolvedValueOnce([
      {
        id: 'm1',
        role: 'user',
        content: 'Was steht drin?',
        tool_calls: null,
        tool_results: null,
        user_id: 'u1',
        status: 'complete',
        created_at: '2026-09-23T10:00:00Z',
        attachments: [
          {
            id: 'a1',
            name: 'antrag.pdf',
            contentType: 'application/pdf',
            preview: '## Seite 1\n\nPräambel\n\n## Seite 2\n\nBeschluss',
            truncated: false,
            pageCount: 2,
          },
        ],
      },
    ]);
    let body: unknown;
    const res = {
      status: () => res,
      json: (b: unknown) => {
        body = b;
        return res;
      },
    };
    await handler({ query: { threadId: 't1' }, user: { id: 'u1' } }, res);

    const [message] = body as Array<{ attachments: Array<{ preview: string }> }>;
    expect(message!.attachments[0]!.preview).toBe('Präambel\n\nBeschluss');
  });
});

describe('GET /api/chat-service/messages — notebook reader chips', () => {
  it('restores the reader hand-over as attachment chips after a reload', async () => {
    const DOC = '00000000-0000-4000-8000-000000000001';
    query.mockResolvedValueOnce([
      {
        id: 'm1',
        role: 'user',
        content: 'Fasse dieses Dokument zusammen.',
        tool_calls: null,
        tool_results: {
          roleName: 'Pressesprecher*in',
          notebookSources: [
            { ref: { documentId: DOC, notebookId: null }, title: 'Antrag Radweg' },
            {
              ref: { collectionId: 'hamburg-system', sourceUrl: 'https://gruene-hamburg.de/a' },
              title: null,
            },
            { ref: { documentId: 'not-a-uuid' }, title: 'kaputt' },
          ],
        },
        user_id: 'u1',
        status: 'complete',
        created_at: '2026-10-22T10:00:00Z',
        attachments: [],
      },
    ]);
    let body: unknown;
    const res = {
      status: () => res,
      json: (b: unknown) => {
        body = b;
        return res;
      },
    };
    await handler({ query: { threadId: 't1' }, user: { id: 'u1' } }, res);

    const [message] = body as Array<{
      attachments?: unknown[];
      metadata: Record<string, unknown>;
    }>;
    // A malformed entry drops the whole list rather than half-restoring it.
    expect(message!.attachments).toBeUndefined();
    expect(message!.metadata.roleName).toBe('Pressesprecher*in');
  });

  it('maps each persisted reader source to a chip', async () => {
    const DOC = '00000000-0000-4000-8000-000000000001';
    query.mockResolvedValueOnce([
      {
        id: 'm1',
        role: 'user',
        content: 'Fasse dieses Dokument zusammen.',
        tool_calls: null,
        tool_results: {
          notebookSources: [
            { ref: { documentId: DOC, notebookId: 'nb-1' }, title: 'Antrag Radweg' },
            {
              ref: { collectionId: 'hamburg-system', sourceUrl: 'https://gruene-hamburg.de/a' },
              title: null,
            },
          ],
        },
        user_id: 'u1',
        status: 'complete',
        created_at: '2026-10-22T10:00:00Z',
        attachments: [],
      },
    ]);
    let body: unknown;
    const res = {
      status: () => res,
      json: (b: unknown) => {
        body = b;
        return res;
      },
    };
    await handler({ query: { threadId: 't1' }, user: { id: 'u1' } }, res);

    const [message] = body as Array<{ attachments: unknown[] }>;
    expect(message!.attachments).toEqual([
      {
        id: `notebook-source-${DOC}`,
        name: 'Antrag Radweg',
        contentType: 'application/x-gruenerator-notebook-source',
        preview: '',
        truncated: false,
      },
      {
        id: 'notebook-source-hamburg-system:https://gruene-hamburg.de/a',
        name: 'Notebook-Dokument',
        contentType: 'application/x-gruenerator-notebook-source',
        preview: '',
        truncated: false,
      },
    ]);
  });
});

describe('opening a thread', () => {
  it('marks its team-chat notification bundle read', async () => {
    await load({});
    expect(markGroupAsRead).toHaveBeenCalledWith('group-chat:t1', 'u1');
  });
});

describe('DELETE /api/chat-service/messages', () => {
  const clear = deletes.at(-1) as Handler;
  const THREAD = '550e8400-e29b-41d4-a716-446655440001';

  async function run() {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await clear({ query: { threadId: THREAD }, user: { id: 'owner-1' } }, res);
    return res;
  }

  beforeEach(() => {
    query.mockReset().mockResolvedValue([{ user_id: 'owner-1' }]);
    isThreadOwner.mockReset().mockResolvedValue(true);
  });

  it('clears the thread for its owner', async () => {
    const res = await run();
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(query.mock.calls.some(([sql]) => /DELETE FROM chat_messages/i.test(sql as string))).toBe(
      true
    );
  });

  it('keeps the history of a team chat whose starter left the project', async () => {
    isThreadOwner.mockResolvedValue(false);
    const res = await run();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(query.mock.calls.some(([sql]) => /DELETE FROM chat_messages/i.test(sql as string))).toBe(
      false
    );
  });
});

describe('GET /api/chat-service/messages — „Von selbst merken"', () => {
  it('passes the review’s changes through, so the chip survives a reload', async () => {
    const memoryChanges = [{ id: 'm-1', kind: 'fakt', text: 'Aus Köln.', action: 'added' }];
    expect((await load({ intent: 'direct', memoryChanges })).memoryChanges).toEqual(memoryChanges);
  });

  it('drops an empty list and malformed entries', async () => {
    expect(await load({ intent: 'direct', memoryChanges: [] })).not.toHaveProperty('memoryChanges');
    expect(
      await load({ intent: 'direct', memoryChanges: [{ id: 'm-1', action: 'deleted' }] })
    ).not.toHaveProperty('memoryChanges');
  });
});
