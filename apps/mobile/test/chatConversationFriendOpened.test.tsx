import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import ChatConversationScreen from '../app/(focused)/chat-conversation';

const mockUseFriendOpened = jest.fn();
let mockFocused = true;

jest.mock('@gruenerator/chat', () => ({
  useFriendOpened: (...args: unknown[]) => mockUseFriendOpened(...args),
  findRegistryAgent: () => null,
  getUserAgentMentionables: () => [],
}));
jest.mock('@gruenerator/shared/hooks', () => ({
  useAuth: () => ({ locale: 'de-DE' }),
  useFriends: () => ({ data: [{ id: 'assistenz', threadId: 'thread-uuid' }] }),
}));
jest.mock('@gruenerator/shared/grueneratoren', () => ({
  useUserAgents: () => ({ data: [] }),
  usePublicUserAgents: () => ({ data: [] }),
}));
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useLocalSearchParams: () => ({ threadId: 'groala-abc123' }),
  useIsFocused: () => mockFocused,
}));
jest.mock('@assistant-ui/react-native', () => ({
  useAui: () => null,
  useAuiState: () => false,
}));
jest.mock('../components/chat', () => ({ AssistantThread: () => null }));
jest.mock('../components/chat/ChatBackdrop', () => ({ ChatBackdrop: () => null }));
jest.mock('../components/chat/InitialTurnSender', () => ({ InitialTurnSender: () => null }));
jest.mock('../components/navigation/ScreenScaffold', () => ({ ScreenScaffold: () => null }));
jest.mock('../components/voice/VoiceCall', () => ({}));
jest.mock('../components/voice/WaveformIcon', () => ({ WaveformIcon: () => null }));
jest.mock('../hooks/useChatAgentSelection', () => ({ useChatAgentSelection: () => {} }));
jest.mock('../hooks/useLinkedThreadId', () => ({ useLinkedThreadId: () => 'thread-uuid' }));
jest.mock('../hooks/useMentionablesSync', () => ({
  useMentionCatalog: (read: () => unknown) => read(),
}));
jest.mock('../providers/MobileChatProvider', () => ({ MobileChatProvider: () => null }));
jest.mock('../services/projectChatThread', () => ({ runProjectChatHandoff: () => {} }));

describe('chat-conversation: Geöffnet', () => {
  let change: (state: AppStateStatus) => void;

  beforeEach(() => {
    mockUseFriendOpened.mockClear();
    mockFocused = true;
    Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => 'active' });
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      change = listener as typeof change;
      return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
    });
  });

  it('meldet den Friend-Chat nur bei aktiver App und fokussiertem Bildschirm', async () => {
    const view = await render(<ChatConversationScreen />);
    expect(mockUseFriendOpened).toHaveBeenLastCalledWith('assistenz', true);

    await act(() => change('background'));
    expect(mockUseFriendOpened).toHaveBeenLastCalledWith('assistenz', false);
    await act(() => change('active'));
    expect(mockUseFriendOpened).toHaveBeenLastCalledWith('assistenz', true);

    mockFocused = false;
    await view.rerender(<ChatConversationScreen />);
    expect(mockUseFriendOpened).toHaveBeenLastCalledWith('assistenz', false);
  });
});
