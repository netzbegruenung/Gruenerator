/**
 * „Temporärer Chat" an der Thread-REST-Tür: Anlegen (fester Titel, Spalte,
 * kein Team-Chat) und die Liste, die ihn nie zeigt — außer bei der Suche nach
 * genau diesem Thread (Neuladen, Deeplink).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const assertCanShare = vi.fn();
const insertThread = vi.fn();
const query = vi.fn();

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query, queryOne: vi.fn() }),
}));
vi.mock('../../services/groups/groupMembership.js', () => ({
  assertCanShareToGroup: (groupId: string, userId: string) => assertCanShare(groupId, userId),
}));
vi.mock('../../services/chat/threadRecallEmbeddingService.js', () => ({}));
const threadNeedsTitle = vi.fn(async () => true);
const generateThreadTitle = vi.fn(async () => 'Generiert');
vi.mock('../../services/chat/threadTitleService.js', () => ({
  threadNeedsTitle: () => threadNeedsTitle(),
  generateThreadTitle: () => generateThreadTitle(),
}));
vi.mock('./services/threadAccessService.js', () => ({
  canWriteThread: vi.fn(async () => true),
  getThreadAccessLevel: vi.fn(async () => 'owner'),
  isThreadOwner: vi.fn(async () => true),
}));
vi.mock('./services/attachmentPersistenceService.js', () => ({}));
vi.mock('./services/threadPersistenceService.js', () => ({
  getThreadSettings: vi.fn(),
  updateThreadSettings: vi.fn(),
  insertThreadWithSlugRetry: (...args: unknown[]) => insertThread(...args),
}));

const { threadsContractRouter } = await import('./threadsContractRouter.js');

const req = { user: { id: 'user-1' } } as unknown as Request;
const GROUP = '73023915-b1b6-4bea-9046-4cf0784561df';
const THREAD = '0b6f0e8e-4d1e-4c55-9a43-5b6c3a2f9a11';
const AT = new Date('2026-12-03T10:00:00Z');

function row(temporary: boolean) {
  return {
    id: THREAD,
    user_id: 'user-1',
    agent_id: 'gruenerator-universal',
    title: temporary ? 'Temporärer Chat' : null,
    slug_suffix: 'abc123',
    created_at: AT,
    updated_at: AT,
    is_temporary: temporary,
  };
}

beforeEach(() => {
  assertCanShare.mockReset().mockResolvedValue({});
  query.mockReset();
  insertThread.mockReset();
  generateThreadTitle.mockClear();
});

describe('create temporary', () => {
  function captureInsert(temporary: boolean): { params: unknown[] } {
    const captured: { params: unknown[] } = { params: [] };
    query.mockImplementation((_sql: string, params: unknown[]) => {
      captured.params = params;
      return Promise.resolve([row(temporary)]);
    });
    insertThread.mockImplementation(async (run: (slug: string) => Promise<unknown>) =>
      run('abc123')
    );
    return captured;
  }

  it('stores is_temporary and the fixed title, and echoes `temporary`', async () => {
    const insert = captureInsert(true);

    const res = await threadsContractRouter.create({
      req,
      body: { title: 'Wird ignoriert', temporary: true },
    } as never);

    expect(res.status).toBe(201);
    expect(insert.params[2]).toBe('Temporärer Chat');
    expect(insert.params[6]).toBe(true);
    expect((res as { body: { temporary?: boolean } }).body.temporary).toBe(true);
  });

  it('allows a temporary chat inside a Projekt', async () => {
    const insert = captureInsert(true);

    const res = await threadsContractRouter.create({
      req,
      body: { groupId: GROUP, temporary: true },
    } as never);

    expect(res.status).toBe(201);
    expect(insert.params[5]).toBe(GROUP);
    expect(insert.params[6]).toBe(true);
  });

  it('refuses a temporary team chat and creates nothing', async () => {
    const res = await threadsContractRouter.create({
      req,
      body: { groupId: GROUP, teamShared: true, temporary: true },
    } as never);

    expect(res).toMatchObject({ status: 400, body: { code: 'temporary_chat_not_shareable' } });
    expect(insertThread).not.toHaveBeenCalled();
  });

  it('leaves a regular chat regular and sends no `temporary`', async () => {
    const insert = captureInsert(false);

    const res = await threadsContractRouter.create({ req, body: {} } as never);

    expect(insert.params[6]).toBe(false);
    expect((res as { body: Record<string, unknown> }).body).not.toHaveProperty('temporary');
  });
});

describe('list hides temporary chats', () => {
  function listSql(): string {
    const sql = query.mock.calls[0]?.[0] as string;
    return sql.replace(/\s+/g, ' ');
  }

  it('filters them out of the plain list', async () => {
    query.mockResolvedValue([]);

    await threadsContractRouter.list({ req, query: {} } as never);

    expect(listSql()).toContain('AND t.is_temporary = false');
  });

  it('filters them out of a paged list', async () => {
    query.mockResolvedValue([]);

    await threadsContractRouter.list({ req, query: { limit: 20 } } as never);

    expect(listSql()).toContain('AND t.is_temporary = false');
  });

  it('still finds one by threadId (reload) and marks it temporary', async () => {
    query.mockResolvedValue([{ ...row(true), status: 'regular', thread_type: 'chat', tags: [] }]);

    const res = await threadsContractRouter.list({ req, query: { threadId: THREAD } } as never);

    expect(listSql()).not.toContain('is_temporary = false');
    const body = (res as { body: Array<{ temporary?: boolean }> }).body;
    expect(body[0]?.temporary).toBe(true);
  });

  it('still finds one by slugSuffix (deep link)', async () => {
    query.mockResolvedValue([]);

    await threadsContractRouter.list({ req, query: { slugSuffix: 'abc123' } } as never);

    expect(listSql()).not.toContain('is_temporary = false');
  });
});

describe('generate-title skips temporary chats', () => {
  it('generates nothing even when the title was emptied', async () => {
    query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('FROM chat_threads')
          ? [{ id: THREAD, user_id: 'user-1', is_temporary: true }]
          : [
              { role: 'user', content: 'Hallo' },
              { role: 'assistant', content: 'Hi' },
            ]
      )
    );

    const res = await threadsContractRouter.generateTitle({
      req,
      params: { threadId: THREAD },
    } as never);

    expect(res).toMatchObject({ status: 202, body: { status: 'skipped', reason: 'temporary' } });
    expect(generateThreadTitle).not.toHaveBeenCalled();
  });

  it('still titles a regular chat', async () => {
    query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('FROM chat_threads')
          ? [{ id: THREAD, user_id: 'user-1', is_temporary: false }]
          : [
              { role: 'user', content: 'Hallo' },
              { role: 'assistant', content: 'Hi' },
            ]
      )
    );

    const res = await threadsContractRouter.generateTitle({
      req,
      params: { threadId: THREAD },
    } as never);

    expect(res).toMatchObject({ status: 202, body: { status: 'accepted', title: 'Generiert' } });
  });
});
