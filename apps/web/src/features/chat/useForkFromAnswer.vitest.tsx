/** „Ab hier neuer Chat": copies up to the answer, opens the copy, says why not. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  threadId: null as string | null,
  temporary: false,
  agentId: 'gruenerator-universal',
}));
const fork = vi.fn();
const navigate = vi.fn();
const reload = vi.fn();
const toastError = vi.fn();

vi.mock('sonner', () => ({ toast: { error: toastError } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ chatThreadSharing: { fork } }),
}));
vi.mock('@gruenerator/chat', () => ({
  getThreadAgentId: () => h.agentId,
  requestThreadListReload: reload,
  useAgentStore: (selector: (s: unknown) => unknown) => selector({ currentThreadId: h.threadId }),
}));
vi.mock('@/features/chat/TemporaryChat', () => ({ useIsTemporaryChat: () => h.temporary }));

const { useForkFromAnswer } = await import('./useForkFromAnswer');

const callback = () => renderHook(() => useForkFromAnswer()).result.current;
const press = async () => {
  const run = callback();
  await act(() => run!('m-1'));
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(h, { threadId: 't-1', temporary: false, agentId: 'gruenerator-universal' });
});

describe('useForkFromAnswer', () => {
  it('copies up to the answer and opens the copy', async () => {
    fork.mockResolvedValue({
      status: 200,
      body: { threadId: 't-2', slugSuffix: 'abc234', title: 'Kopie von Radwege' },
    });
    await press();
    expect(fork).toHaveBeenCalledWith({
      params: { threadId: 't-1' },
      body: { upToMessageId: 'm-1' },
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/chat/kopie-von-radwege-abc234');
  });

  it('says so when the answer is gone and stays where it is', async () => {
    fork.mockResolvedValue({ status: 404, body: {} });
    await press();
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining('nicht gefunden'));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('reports a failed copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fork.mockRejectedValue(new Error('offline'));
    await press();
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining('nicht kopiert'));
  });

  it.each([
    ['no chat is open', { threadId: null }],
    ['the chat is temporary', { temporary: true }],
    ['it is a friend chat', { agentId: 'gruenerator-friend-social' }],
  ])('is not offered when %s', (_label, state) => {
    Object.assign(h, state);
    expect(callback()).toBeNull();
  });
});
