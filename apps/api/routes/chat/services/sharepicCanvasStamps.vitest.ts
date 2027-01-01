import { describe, expect, it, vi } from 'vitest';

import { dropDeadCanvasStamps } from './sharepicCanvasStamps.js';

const LIVE = '11111111-1111-4111-8111-111111111111';
const TRASHED = '22222222-2222-4222-8222-222222222222';

/** Postgres stand-in: only `LIVE` exists outside the trash. */
function pgWith(liveIds: string[]) {
  return {
    query: vi.fn(async (sql: string, params: unknown[]) => {
      expect(sql).toContain('deleted_at IS NULL');
      return (params[0] as string[]).filter((id) => liveIds.includes(id)).map((id) => ({ id }));
    }),
  };
}

const meta = (toolName: string, canvasIds: Array<string | undefined>) => ({
  toolCalls: [
    {
      toolName,
      result: {
        variants: canvasIds.map((canvasId, i) => ({ id: `v${i}`, ...(canvasId && { canvasId }) })),
      },
    },
  ],
});

describe('dropDeadCanvasStamps', () => {
  it('keeps a live stamp and drops one whose canvas is in the trash', async () => {
    const m = meta('sharepic', [LIVE, TRASHED, undefined]);

    await dropDeadCanvasStamps(pgWith([LIVE]), [m]);

    expect(m.toolCalls[0]!.result.variants).toEqual([
      { id: 'v0', canvasId: LIVE },
      { id: 'v1' },
      { id: 'v2' },
    ]);
  });

  it('covers edit_sharepic calls and every message in one lookup', async () => {
    const pg = pgWith([]);
    const a = meta('edit_sharepic', [TRASHED]);
    const b = meta('sharepic', [LIVE]);

    await dropDeadCanvasStamps(pg, [a, null, 'not-json', b]);

    expect(pg.query).toHaveBeenCalledTimes(1);
    expect(a.toolCalls[0]!.result.variants[0]).toEqual({ id: 'v0' });
    expect(b.toolCalls[0]!.result.variants[0]).toEqual({ id: 'v0' });
  });

  it('leaves other tools alone and skips the query without stamps', async () => {
    const pg = pgWith([]);
    const other = meta('create_presentation', [TRASHED]);

    await dropDeadCanvasStamps(pg, [other, meta('sharepic', [undefined])]);

    expect(pg.query).not.toHaveBeenCalled();
    expect(other.toolCalls[0]!.result.variants[0]).toEqual({ id: 'v0', canvasId: TRASHED });
  });

  it('keeps the stamps when the lookup fails', async () => {
    const m = meta('sharepic', [TRASHED]);

    await dropDeadCanvasStamps({ query: vi.fn().mockRejectedValue(new Error('db down')) }, [m]);

    expect(m.toolCalls[0]!.result.variants[0]).toEqual({ id: 'v0', canvasId: TRASHED });
  });
});
