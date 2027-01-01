import { FRIEND_PROACTIVE_INTENT } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../stores/chatConfigStore';

import { isFriendMessage, reportFriendSignal } from './friendSignals';

const msg = (streamMetadata: Record<string, unknown>) => ({
  metadata: { custom: { streamMetadata } },
});

describe('isFriendMessage', () => {
  it('erkennt proaktive Friend-Nachrichten ohne Trace', () => {
    expect(isFriendMessage(msg({ intent: FRIEND_PROACTIVE_INTENT }))).toBe(true);
  });
  it('lehnt Nachrichten mit Trace oder fremdem Intent ab', () => {
    expect(isFriendMessage(msg({ traceId: 't', intent: FRIEND_PROACTIVE_INTENT }))).toBe(false);
    expect(isFriendMessage(msg({ intent: 'direct' }))).toBe(false);
    expect(isFriendMessage({})).toBe(false);
  });
});

describe('reportFriendSignal', () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  beforeEach(() => {
    fetchMock.mockClear();
    useChatConfigStore.setState({ fetch: fetchMock });
  });

  it('postet JSON an den Signal-Endpunkt', () => {
    reportFriendSignal({ kind: 'copied_text', messageId: 'm-1' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/friends/signal');
    expect(JSON.parse(init.body as string)).toEqual({ kind: 'copied_text', messageId: 'm-1' });
  });

  it('wirft nicht, wenn fetch abgelehnt wird', async () => {
    useChatConfigStore.setState({ fetch: () => Promise.reject(new Error('offline')) });
    expect(() => reportFriendSignal({ kind: 'downloaded', variantId: 'v' })).not.toThrow();
    await Promise.resolve();
  });
});
