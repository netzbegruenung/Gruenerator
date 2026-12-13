import { beforeEach, describe, expect, it, vi } from 'vitest';

const { recordSignal } = vi.hoisted(() => ({ recordSignal: vi.fn() }));

vi.mock('../../services/friends/friendSignals.js', () => ({ recordSignal }));
vi.mock('../../utils/getAuthedUser.js', () => ({
  getAuthedUser: () => ({ id: 'u1', email: 'a@b.de' }),
}));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { friendsContractRouter } from './friendsContractRouter.js';

type SignalArgs = Parameters<typeof friendsContractRouter.signal>[0];
const call = (body: object) => friendsContractRouter.signal({ req: {}, body } as SignalArgs);
const THREAD = '11111111-1111-4111-8111-111111111111';

describe('friends.signal', () => {
  beforeEach(() => {
    recordSignal.mockReset();
  });

  it('answers 204 even when no suggestion matches', async () => {
    recordSignal.mockResolvedValue(false);
    const res = await call({ kind: 'copied_text', messageId: THREAD });
    expect(res.status).toBe(204);
    expect(recordSignal).toHaveBeenCalledTimes(1);
  });

  it('falls back to the thread when a revised variant matches nothing', async () => {
    recordSignal.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await call({ kind: 'downloaded', variantId: 'v-rev', threadId: THREAD });
    expect(recordSignal).toHaveBeenNthCalledWith(1, 'u1', { variantId: 'v-rev' }, 'downloaded');
    expect(recordSignal).toHaveBeenNthCalledWith(2, 'u1', { threadId: THREAD }, 'downloaded');
  });

  it('does not ask the thread when the variant matched', async () => {
    recordSignal.mockResolvedValue(true);
    await call({ kind: 'opened_editor', variantId: 'v1', threadId: THREAD });
    expect(recordSignal).toHaveBeenCalledTimes(1);
  });
});
