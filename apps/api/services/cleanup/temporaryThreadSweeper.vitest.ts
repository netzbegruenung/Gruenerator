/**
 * Der Sweeper für den „Temporären Chat": Stichtag 24 h vor jetzt, jeder
 * gefundene Thread wird wirklich gelöscht (kein Probelauf), ein Fehler bei
 * einem hält die anderen nicht auf. Ob die SQL die letzte Nachricht misst,
 * belegt `temporaryThreadSweeper.db.vitest.ts` gegen Postgres.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listExpiredTemporaryThreads = vi.fn();
const purgeTemporaryThread = vi.fn();

vi.mock('../../routes/chat/services/threadTrashService.js', () => ({
  listExpiredTemporaryThreads,
  purgeTemporaryThread,
}));
vi.mock('../../utils/reportBackgroundError.js', () => ({ reportBackgroundError: vi.fn() }));

const { sweepTemporaryThreads, TEMPORARY_THREAD_TTL_MS } =
  await import('./temporaryThreadSweeper.js');

const NOW = new Date('2026-12-03T12:00:00.000Z');

beforeEach(() => {
  listExpiredTemporaryThreads.mockReset();
  purgeTemporaryThread.mockReset();
});

describe('sweepTemporaryThreads', () => {
  it('lists and deletes with a cutoff 24 hours before now', async () => {
    listExpiredTemporaryThreads.mockResolvedValue(['t1', 't2']);
    purgeTemporaryThread.mockResolvedValue(true);

    const report = await sweepTemporaryThreads(NOW);

    const cutoff = new Date(NOW.getTime() - TEMPORARY_THREAD_TTL_MS);
    expect(TEMPORARY_THREAD_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(listExpiredTemporaryThreads).toHaveBeenCalledWith(cutoff, expect.any(Number));
    expect(purgeTemporaryThread).toHaveBeenCalledWith('t1', cutoff);
    expect(purgeTemporaryThread).toHaveBeenCalledWith('t2', cutoff);
    expect(report).toEqual({ found: 2, deleted: 2, failed: 0 });
  });

  it('counts a thread that got a new message meanwhile as not deleted', async () => {
    listExpiredTemporaryThreads.mockResolvedValue(['t1']);
    purgeTemporaryThread.mockResolvedValue(false);

    expect(await sweepTemporaryThreads(NOW)).toEqual({ found: 1, deleted: 0, failed: 0 });
  });

  it('keeps going after one failed delete', async () => {
    listExpiredTemporaryThreads.mockResolvedValue(['bad', 'good']);
    purgeTemporaryThread.mockImplementation(async (id: string) => {
      if (id === 'bad') throw new Error('boom');
      return true;
    });

    expect(await sweepTemporaryThreads(NOW)).toEqual({ found: 2, deleted: 1, failed: 1 });
  });
});
