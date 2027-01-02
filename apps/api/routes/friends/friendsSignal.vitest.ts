import { beforeEach, describe, expect, it, vi } from 'vitest';

const { captureCommunityPost, recordSignal, recordVariantSignal } = vi.hoisted(() => ({
  captureCommunityPost: vi.fn(),
  recordSignal: vi.fn(),
  recordVariantSignal: vi.fn(),
}));

vi.mock('../../services/friends/friendSignals.js', () => ({ recordSignal, recordVariantSignal }));
vi.mock('../../services/friendsCommunity/communityPosts.js', () => ({ captureCommunityPost }));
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
    recordVariantSignal.mockReset();
  });

  it('answers 204 even when no suggestion matches', async () => {
    recordSignal.mockResolvedValue(false);
    const res = await call({ kind: 'copied_text', messageId: THREAD });
    expect(res.status).toBe(204);
    expect(recordSignal).toHaveBeenCalledTimes(1);
  });

  it('hands a sharepic signal to the variant lookup with its thread', async () => {
    recordVariantSignal.mockResolvedValue(undefined);
    await call({ kind: 'downloaded', variantId: 'v-rev', threadId: THREAD });
    expect(recordVariantSignal).toHaveBeenCalledWith('u1', 'v-rev', THREAD, 'downloaded');
    expect(recordSignal).not.toHaveBeenCalled();
  });

  it('answers 204 when recording fails', async () => {
    recordVariantSignal.mockRejectedValue(new Error('db down'));
    const res = await call({ kind: 'opened_editor', variantId: 'v1', threadId: THREAD });
    expect(res.status).toBe(204);
  });
});

describe('friends.shareToCommunity', () => {
  type ShareArgs = Parameters<typeof friendsContractRouter.shareToCommunity>[0];
  const share = () =>
    friendsContractRouter.shareToCommunity({ req: {}, body: { messageId: THREAD } } as ShareArgs);

  it('hands over the signed-in person and answers 204, stored or not', async () => {
    captureCommunityPost.mockResolvedValue('no_social_recipe');
    expect((await share()).status).toBe(204);
    expect(captureCommunityPost).toHaveBeenCalledWith({ userId: 'u1', messageId: THREAD });
  });

  it('answers 204 when storing fails', async () => {
    captureCommunityPost.mockRejectedValue(new Error('db down'));
    expect((await share()).status).toBe(204);
  });
});
