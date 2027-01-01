/**
 * The crumb's chat title is assistant-ui's `threadListItem.title`, the same
 * source the sidebar renders — so a title that changes WITHOUT going through
 * `adapter.rename()` (server-side AI title picked up by `threads.reload()`)
 * shows up here too. The old `useAgentStore.currentThreadTitle` mirror only
 * heard about our own rename/fetch/generateTitle calls.
 */
import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  useRemoteThreadListRuntime,
  type AssistantRuntime,
  type ChatModelAdapter,
  type RemoteThreadListAdapter,
} from '@assistant-ui/react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ChatCollaborationProvider } from '../../context/ChatCollaborationContext';
import {
  cacheThreadShareMetaForTest,
  setThreadGroupId,
} from '../../runtime/GrueneratorThreadListAdapter';
import { useAgentStore } from '../../stores/chatStore';

import { ThreadProjectCrumb } from './ThreadProjectCrumb';

vi.mock('@gruenerator/shared/groups', () => ({
  buildGroupPath: (g: { id: string }) => `/projekte/${g.id}`,
  useUserGroups: () => ({ data: [{ id: 'g1', name: 'Wärmewende' }] }),
}));
vi.mock('@gruenerator/collab', () => ({ useCollaborators: () => [] }));

const modelAdapter: ChatModelAdapter = {
  async *run() {
    yield { content: [{ type: 'text', text: 'Antwort' }] };
  },
};

function useTestThreadRuntime() {
  return useLocalRuntime(modelAdapter);
}

function makeAdapter(titleRef: { current: string }) {
  const adapter: RemoteThreadListAdapter = {
    list: vi.fn(async () => ({
      threads: [{ remoteId: 't1', status: 'regular' as const, title: titleRef.current }],
    })),
    async fetch(id: string) {
      return { remoteId: id, status: 'regular' as const, title: titleRef.current };
    },
    async initialize() {
      return { remoteId: 'minted', externalId: undefined };
    },
    async rename() {},
    async archive() {},
    async unarchive() {},
    async delete() {},
    async generateTitle() {
      throw new Error('not used');
    },
  };
  return adapter;
}

describe('ThreadProjectCrumb title', () => {
  it('follows threadListItem.title, also when it changes without rename()', async () => {
    const titleRef = { current: 'Erster Titel' };
    const adapter = makeAdapter(titleRef);
    const box: { runtime: AssistantRuntime | null } = { runtime: null };
    useAgentStore.setState({ currentThreadId: 't1' });
    setThreadGroupId('t1', 'g1');
    cacheThreadShareMetaForTest('t1', { accessType: 'owner', teamShared: false });

    function Harness() {
      const runtime = useRemoteThreadListRuntime({ runtimeHook: useTestThreadRuntime, adapter });
      box.runtime = runtime;
      return (
        <AssistantRuntimeProvider runtime={runtime}>
          <ChatCollaborationProvider
            value={{
              provider: null,
              typingUsers: [],
              setTyping: () => {},
              broadcastNewMessage: () => {},
            }}
          >
            <ThreadProjectCrumb />
          </ChatCollaborationProvider>
        </AssistantRuntimeProvider>
      );
    }
    render(<Harness />);

    // Draft / no title yet: the crumb shows the project but no title segment.
    expect(screen.queryByText('Erster Titel')).not.toBeInTheDocument();

    await waitFor(() => expect(box.runtime!.threads.getState().threadIds).toContain('t1'));
    await act(async () => {
      await box.runtime!.threads.switchToThread('t1');
    });
    await waitFor(() => expect(screen.getByText('Erster Titel')).toBeInTheDocument());

    // Server renamed it (AI title); we only learn through the list reload.
    titleRef.current = 'KI-Titel';
    await act(async () => {
      await box.runtime!.threads.reload();
    });
    await waitFor(() => expect(screen.getByText('KI-Titel')).toBeInTheDocument());
  });
});
