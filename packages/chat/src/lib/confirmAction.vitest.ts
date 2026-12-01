import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../stores/chatConfigStore';

import { confirmChatAction } from './confirmAction';

import type { ConfirmActionData } from '../types/messageMetadata';

const action = {
  threadId: 't1',
  actionId: 'a1',
  type: 'edit_doc_text',
} as ConfirmActionData;

function respondWith(body: unknown, ok = true) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(body),
  });
  useChatConfigStore.setState({
    fetch: fetchMock as never,
    endpoints: { ...useChatConfigStore.getState().endpoints, chatConfirm: '/confirm' },
  });
}

beforeEach(() => vi.restoreAllMocks());

describe('confirmChatAction', () => {
  it('hands on the applied passages of a confirmed text edit', async () => {
    respondWith({ success: true, url: '/document/d1', appliedPassages: ['Er wächst.', 7] });
    expect(await confirmChatAction(action, true)).toEqual({
      status: 'confirmed',
      url: '/document/d1',
      appliedPassages: ['Er wächst.'],
    });
  });

  it('has no passages for other actions', async () => {
    respondWith({ success: true, url: null });
    expect(await confirmChatAction(action, true)).toMatchObject({ appliedPassages: [] });
  });
});
