import { FRIEND_PROACTIVE_INTENT } from '@gruenerator/contracts';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../stores/chatConfigStore';

import { useFeedbackAdapter } from './useFeedbackAdapter';

type SubmitArgs = Parameters<ReturnType<typeof useFeedbackAdapter>['submit']>[0];

const message = (id: string, streamMetadata: Record<string, unknown>) =>
  ({ id, metadata: { custom: { streamMetadata } } }) as unknown as SubmitArgs['message'];

describe('useFeedbackAdapter — Friend messages', () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));

  beforeEach(() => {
    fetchMock.mockClear();
    useChatConfigStore.setState({ fetch: fetchMock });
  });

  it('sends a rating of a proactive Friend message to the friends endpoint by message id', () => {
    const { result } = renderHook(() => useFeedbackAdapter());
    void result.current.submit({
      message: message('m-1', { intent: FRIEND_PROACTIVE_INTENT }),
      type: 'negative',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(useChatConfigStore.getState().endpoints.friendFeedback);
    expect(JSON.parse(init.body as string)).toEqual({ messageId: 'm-1', value: 'negative' });
  });

  it('keeps traced messages on the Langfuse endpoint', () => {
    const { result } = renderHook(() => useFeedbackAdapter());
    void result.current.submit({
      message: message('m-2', { traceId: 't-1', intent: FRIEND_PROACTIVE_INTENT }),
      type: 'positive',
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(useChatConfigStore.getState().endpoints.feedback);
    expect(JSON.parse(init.body as string)).toEqual({ traceId: 't-1', value: 'positive' });
  });

  it('sends nothing for an untraced ordinary message', () => {
    const { result } = renderHook(() => useFeedbackAdapter());
    void result.current.submit({ message: message('m-3', { intent: 'direct' }), type: 'positive' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
