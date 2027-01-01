/**
 * ChatPage renders before the lazy assistant-ui runtime chunk is mounted. Its
 * document title reads the open thread through `useAuiState`, which throws
 * "requires an AuiProvider" outside the provider — so that read lives in a
 * child that only mounts once `useChatRuntimeReady()` is true.
 */
import { AssistantRuntimeProvider, useLocalRuntime } from '@assistant-ui/react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const chat = vi.hoisted(() => ({ ready: false }));

vi.mock('@gruenerator/chat', () => {
  const state = {
    chatViewMode: 'thread',
    currentThreadId: null,
    selectedAgentId: null,
    selectedNotebookId: 'x',
    threadMode: 'chat',
    temporaryDraft: false,
    resetChatContext: () => {},
    setPendingGroup: () => {},
  };
  const useAgentStore = Object.assign((sel: (s: typeof state) => unknown) => sel(state), {
    getState: () => state,
  });
  return {
    useAgentStore,
    useChatRuntimeReady: () => chat.ready,
    ForkFromMessageProvider: ({ children }: { children: unknown }) => children,
    ArtifactPanel: () => null,
    ChatThreadRouting: () => null,
    ThreadLoadErrorBanner: () => null,
    GrueneratorThread: () => null,
    SharepicArtifactPanel: () => null,
    setMentionInstance: () => {},
    setMentionLandesverbaende: () => {},
    setMentionLocale: () => {},
    setScheduledTasksEnabled: () => {},
    useArtifactPanelExpanded: () => false,
    useDockedPanelActive: () => false,
    useReportPanelDockable: () => false,
    findRegistryAgent: () => undefined,
    useUserAgentsRegistry: () => () => {},
    useUserLandesverbaende: () => ({ lvIds: null }),
  };
});
vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => ({}) }));
vi.mock('@gruenerator/shared/agents', () => ({
  getLandesverbandHubBySlug: () => null,
  getSystemAgent: () => undefined,
  resolveAgentSlug: () => null,
}));
vi.mock('@gruenerator/ui', () => ({
  useContainerWidth: () => 1200,
  useIsNarrowerThan: () => false,
}));
vi.mock('@/components/common/LoginRequired/withAuthRequired', () => ({
  default: (c: unknown) => c,
}));
vi.mock('@/features/agents/api', () => ({
  usePublicUserAgents: () => ({ data: [] }),
  useSharedUserAgents: () => ({ data: [] }),
  useUserAgents: () => ({ data: [] }),
}));
vi.mock('@/features/chat/ChatHero', () => ({ default: () => null }));
vi.mock('@/features/chat/LandesverbandHub', () => ({ LandesverbandHub: () => null }));
vi.mock('@/features/chat/TemporaryChat', () => ({ TemporaryChatBanner: () => null }));
vi.mock('@/features/chat/useForkFromAnswer', () => ({ useForkFromAnswer: () => null }));
vi.mock('@/features/chat/useRecipeDeepLink', () => ({ useRecipeDeepLink: () => {} }));
vi.mock('@/features/groups/hooks/useGroups', () => ({ useGroupDetails: () => ({ data: null }) }));
vi.mock('@/features/recurring-tasks/useScheduledTasksEnabled', () => ({
  useScheduledTasksEnabled: () => false,
}));
vi.mock('@/features/workplace/chatBackgrounds', () => ({
  resolveChatBackground: () => ({ key: 'neutral' }),
}));
vi.mock('@/features/workplace/workplace-sunrise.css', () => ({}));
vi.mock('@/hooks/useFirstName', () => ({ useFirstName: () => 'Test' }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ locale: 'de-DE', user: null }),
}));
vi.mock('@/utils/platform', () => ({ isDesktopApp: () => false }));

const { default: ChatPage } = await import('./ChatPage');

function WithRuntime({ children }: { children: React.ReactNode }) {
  const runtime = useLocalRuntime({
    async *run() {
      yield { content: [{ type: 'text', text: '' }] };
    },
  });
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>;
}

describe('ChatPage', () => {
  beforeEach(() => {
    chat.ready = false;
  });

  it('renders its shell without an AuiProvider while the runtime is not ready', () => {
    expect(() =>
      render(
        <MemoryRouter>
          <ChatPage />
        </MemoryRouter>
      )
    ).not.toThrow();
  });

  it('mounts the title reader once the runtime is ready', () => {
    chat.ready = true;
    expect(() =>
      render(
        <MemoryRouter>
          <WithRuntime>
            <ChatPage />
          </WithRuntime>
        </MemoryRouter>
      )
    ).not.toThrow();
  });
});
