import { beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pg: null as unknown }));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => holder.pg,
}));

const { dismissHighlight } = await import('../highlights/dismissHighlight.js');

const PARENT = '00000000-0000-4000-8000-000000000001';
const highlight = (id: string) => ({
  id,
  fromUnit: 'c1.s1',
  toUnit: 'c1.s2',
  start: 0,
  end: 60,
  titel: 'Radwege',
  grund: 'Vollständig.',
  score: 0.8,
  source: 'ki',
  childProjectId: null,
});

let stored: { user_id: string; deleted_at: Date | null; highlights: unknown } | null;
const writes: unknown[][] = [];

beforeEach(() => {
  writes.length = 0;
  // A row from before 12/2026: no `dismissed` field yet.
  stored = { user_id: 'u1', deleted_at: null, highlights: [highlight('h1'), highlight('h2')] };
  holder.pg = {
    transaction: async <T>(cb: (c: object) => Promise<T>) => cb({}),
    transactionQueryOne: async (_c: object, sql: string, params: unknown[]) => {
      expect(sql).toMatch(/deleted_at IS NULL\s+FOR UPDATE/);
      return stored && params[1] === stored.user_id && !stored.deleted_at ? stored : null;
    },
    transactionQuery: async (_c: object, _sql: string, params: unknown[]) => {
      writes.push(params);
      return [];
    },
  };
});

const written = () => JSON.parse(writes[0][1] as string) as { id: string; dismissed: boolean }[];

describe('dismissHighlight', () => {
  it('marks only the chosen proposal and reads old rows as not dismissed', async () => {
    expect(await dismissHighlight('u1', PARENT, 'h2', true)).toBe(true);
    expect(written().map((h) => [h.id, h.dismissed])).toEqual([
      ['h1', false],
      ['h2', true],
    ]);
  });

  it('undoes a dismiss', async () => {
    stored!.highlights = [{ ...highlight('h1'), dismissed: true }];
    await dismissHighlight('u1', PARENT, 'h1', false);
    expect(written()[0].dismissed).toBe(false);
  });

  it('answers false for another user, a trashed parent or an unknown proposal', async () => {
    expect(await dismissHighlight('u2', PARENT, 'h1', true)).toBe(false);
    expect(await dismissHighlight('u1', PARENT, 'h9', true)).toBe(false);
    stored!.deleted_at = new Date();
    expect(await dismissHighlight('u1', PARENT, 'h1', true)).toBe(false);
    expect(writes).toEqual([]);
  });
});
