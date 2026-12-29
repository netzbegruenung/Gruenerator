import { type RecentItem, type RecentKind } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { buildRecentEntries, type RecentThread } from './recentEntries';

const thread = (id: string, updatedAt?: number, externalId?: string): RecentThread => ({
  id: `local-${id}`,
  remoteId: id,
  externalId,
  ...(updatedAt === undefined ? {} : { custom: { updatedAt } }),
});
const row = (kind: RecentKind, id: string, date: number): RecentItem => ({
  kind,
  id,
  title: id,
  date: new Date(date).toISOString(),
  href: '/x',
  isOwner: true,
  subtype: null,
});
const build = (over: Partial<Parameters<typeof buildRecentEntries>[0]>) =>
  buildRecentEntries({
    filter: 'all',
    threads: [],
    hasMoreThreads: false,
    rows: [],
    hasMoreRows: false,
    ...over,
  });
const keys = (result: ReturnType<typeof build>) => result.entries.map((entry) => entry.key);

describe('buildRecentEntries', () => {
  it('mixes chats and other formats; a chat without a date is new and leads', () => {
    const result = build({
      threads: [thread('new'), thread('a', 50)],
      rows: [row('doc', 'd', 70), row('board', 'b', 20)],
    });
    expect(keys(result)).toEqual(['local-new', 'doc:d', 'local-a', 'board:b']);
  });

  it('lists a notebook once, by its own row', () => {
    const threads = [thread('notebook:n1', 90, '/notebooks/n1'), thread('notebook:sys', 80, '/n')];
    const rows = [row('notebook', 'n1', 60)];
    expect(keys(build({ threads, rows }))).toEqual(['local-notebook:sys', 'notebook:n1']);
    expect(keys(build({ filter: 'notebook', threads, rows }))).toEqual([
      'local-notebook:sys',
      'notebook:n1',
    ]);
    expect(keys(build({ filter: 'chat', threads, rows }))).toEqual([]);
  });

  it('holds a notebook chat back until the chats have reached its date', () => {
    const notebook = thread('notebook:sys', 10, '/n');
    const rows = [row('doc', 'd', 20)];
    const first = build({ threads: [thread('a', 50), notebook], hasMoreThreads: true, rows });
    expect(keys(first)).toEqual(['local-a']);
    expect(first.loadNext).toBe('chat');

    // The next page is appended behind it.
    const all = build({ threads: [thread('a', 50), notebook, thread('b', 40)], rows });
    expect(keys(all)).toEqual(['local-a', 'local-b', 'doc:d', 'local-notebook:sys']);
  });

  it('draws a sharepic chat the runtime holds as that chat, any other as a row', () => {
    const result = build({
      filter: 'sharepic',
      threads: [thread('x', 95), thread('known', 90)],
      hasMoreThreads: true,
      rows: [row('chat', 'known', 90), row('sharepic', 's', 70), row('chat', 'older', 10)],
    });
    expect(result.entries).toMatchObject([
      { type: 'thread', index: 1 },
      { type: 'row', key: 'sharepic:s' },
      { type: 'row', key: 'chat:older' },
    ]);
    // Unloaded chats do not matter to a list the server filtered.
    expect(result.loadNext).toBeNull();
  });
});
