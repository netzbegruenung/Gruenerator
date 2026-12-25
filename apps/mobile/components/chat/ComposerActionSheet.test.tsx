import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform, View as MockView } from 'react-native';

import { ComposerActionSheet } from './ComposerActionSheet';

// The worklets runtime does not load under jest; the sheet's drag animation is
// not what these tests are about.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView, createAnimatedComponent: (c: unknown) => c },
  useSharedValue: (v: unknown) => ({ get: () => v, set: () => {} }),
  useAnimatedStyle: () => ({}),
  withSpring: (v: unknown) => v,
}));
// Records the sheet's `onDismiss`: on device it fires after the slide-out,
// which a test renderer has no way to play.
const mockModal: { onDismiss?: () => void } = {};
jest.mock('react-native/Libraries/Modal/Modal', () => ({
  __esModule: true,
  default: ({
    visible,
    onDismiss,
    children,
  }: {
    visible: boolean;
    onDismiss?: () => void;
    children: unknown;
  }) => {
    mockModal.onDismiss = onDismiss;
    return visible ? children : null;
  },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const pan = {
    activeOffsetY: () => pan,
    onStart: () => pan,
    onUpdate: () => pan,
    onEnd: () => pan,
  };
  return {
    Gesture: { Pan: () => pan },
    GestureDetector: ({ children }: { children: unknown }) => children,
    GestureHandlerRootView: MockView,
  };
});
jest.mock('expo-haptics', () => ({ impactAsync: () => {}, ImpactFeedbackStyle: {} }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// The real package pulls in ESM-only assistant-stream; the sheet needs only its
// store and lists, and none of them matter for the attach tiles.
jest.mock('@gruenerator/chat', () => {
  const animals = [
    {
      id: 'frosch',
      modelId: 'gruenerator-small',
      name: 'Supergrün',
      figure: 'frosch',
    },
    { id: 'fuchs', modelId: 'auto', name: 'Ausgewogen', figure: 'fuchs' },
  ];
  const state = {
    selectedAgentId: null,
    selectedModel: 'auto',
    searchMode: 'fast',
    threadMode: 'chat',
    pinnedConnector: null,
    customSystemPrompt: null,
    enabledTools: {},
    setSelectedModel: () => {},
    setSearchMode: () => {},
    setThreadMode: () => {},
    setPinnedConnector: () => {},
    toggleTool: () => {},
  };
  return {
    useAgentStore: (select: (s: typeof state) => unknown) => select(state),
    visibleModelAnimals: () => animals,
    animalForModel: () => animals[1],
    animalSvgXml: () => '<svg viewBox="0 0 120 120"></svg>',
    COMPOSER_MODES: [{ mode: 'chat', label: 'Chat', icon: 'chat' }],
    COMPOSER_MODES_TITLE: 'Modus',
    visibleComposerModels: () => [],
    SEARCH_DEPTHS: [{ mode: 'fast', label: 'Schnell', icon: 'fast' }],
    showsSearchDepth: () => false,
    reasoningForModel: () => mockReasoning,
    quickSkillMentionables: () => [],
    functionMentionables: () => [],
    connectorMentionables: () => [],
    connectorId: () => null,
    COMPOSER_TOOLS: [],
    resolveMentionable: () => null,
  };
});
jest.mock('expo-router', () => ({ useRouter: () => ({ push: () => {} }) }));
jest.mock('../../hooks/agents/useUserLibrary', () => ({ useUserLibrary: () => ({ items: [] }) }));
const mockReasoning: {
  key: string;
  level: { value: string; label: string } | null;
  levels: { value: string; label: string; description: string; recommended: boolean }[];
} = {
  levels: [
    { value: 'off', label: 'Kurz', description: '', recommended: false },
    { value: 'auto', label: 'Automatisch', description: '', recommended: true },
  ],
  key: 'gruenerator-medium:gemma-balanced',
  level: { value: 'auto', label: 'Automatisch' },
};
const mockSave = jest.fn();
jest.mock('../../hooks/useReasoningSettings', () => ({
  useReasoningSettings: () => ({ settings: { reasoning: {}, tierModels: {} }, save: mockSave }),
}));
jest.mock('../../hooks/useEnabledModelIds', () => ({ useEnabledModelIds: () => [] }));

function Harness({ onPickFile }: { onPickFile: () => void }) {
  const [visible, setVisible] = useState(true);
  return (
    <ComposerActionSheet
      visible={visible}
      onClose={() => setVisible(false)}
      onPickFile={onPickFile}
    />
  );
}

describe('ComposerActionSheet attach tiles', () => {
  it('on iOS opens the picker only after the sheet has been dismissed', async () => {
    Platform.OS = 'ios';
    const onPickFile = jest.fn();
    await render(<Harness onPickFile={onPickFile} />);
    await fireEvent.press(screen.getByLabelText('Dateien'));
    // The Modal is still sliding out: presenting the picker now is the call
    // iOS swallows, leaving expo-document-picker stuck "in progress".
    expect(onPickFile).not.toHaveBeenCalled();

    await act(() => mockModal.onDismiss?.());
    expect(onPickFile).toHaveBeenCalledTimes(1);
  });

  it('on Android opens the picker as soon as the sheet closes', async () => {
    Platform.OS = 'android';
    const onPickFile = jest.fn();
    await render(<Harness onPickFile={onPickFile} />);

    await fireEvent.press(screen.getByLabelText('Dateien'));
    expect(onPickFile).toHaveBeenCalledTimes(1);
  });

  it('announces its close button as a button (#6271)', async () => {
    await render(<Harness onPickFile={() => {}} />);
    expect(screen.getByRole('button', { name: 'Schließen' })).toBeTruthy();
  });
});

describe('ComposerActionSheet „Nachdenken“', () => {
  it('saves the picked level under the key of the selected model', async () => {
    await render(<Harness onPickFile={() => {}} />);
    await fireEvent.press(screen.getByText('Nachdenken'));
    await fireEvent.press(screen.getByText('Kurz'));
    expect(mockSave).toHaveBeenCalledWith('gruenerator-medium:gemma-balanced', 'off');
  });

  it('shows „Aus“ and opens nothing for a model that never thinks', async () => {
    mockReasoning.level = null;
    await render(<Harness onPickFile={() => {}} />);
    expect(screen.getByText('Aus')).toBeTruthy();
    await fireEvent.press(screen.getByText('Nachdenken'));
    expect(screen.queryByText('Kurz')).toBeNull();
  });
});
