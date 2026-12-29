import { describe, expect, it, vi } from 'vitest';

import type { PendingAction } from '../../../agents/langgraph/ChatGraph/types.js';

const setEx = vi.hoisted(() => vi.fn(async () => 'OK'));
vi.mock('../../../utils/redis/client.js', () => ({ default: { setEx } }));

const { pendingActionStore } = await import('./pendingActionStore.js');

const action = { actionId: 'a1', threadId: 't1', type: 'share_doc' } as unknown as PendingAction;

describe('pendingActionStore.store', () => {
  it('keeps a card five minutes unless the caller asks for longer', async () => {
    await pendingActionStore.store(action);
    await pendingActionStore.store(action, 86_400);

    expect(setEx.mock.calls.map((call) => (call as unknown[])[1])).toEqual([300, 86_400]);
  });
});
