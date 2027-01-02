import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState, type ComponentProps } from 'react';
import { Platform, View as MockView } from 'react-native';

import { ComposerPlusMenu } from './ComposerPlusMenu';

// The worklets runtime does not load under jest. Animations end at once here.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView },
  Easing: { bezier: () => undefined },
  interpolate: () => 0,
  useSharedValue: (v: unknown) => ({ get: () => v, set: () => {} }),
  useAnimatedStyle: () => ({}),
  withDelay: (_ms: number, v: unknown) => v,
  withTiming: (v: unknown, _config: unknown, done?: (finished: boolean) => void) => {
    done?.(true);
    return v;
  },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: () => void) => fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// Records `onDismiss`: on device it fires once the Modal is gone, which a test
// renderer has no way to play.
const mockModal: { onDismiss?: () => void; onRequestClose?: () => void } = {};
jest.mock('react-native/Libraries/Modal/Modal', () => ({
  __esModule: true,
  default: ({
    visible,
    onDismiss,
    onRequestClose,
    children,
  }: {
    visible: boolean;
    onDismiss?: () => void;
    onRequestClose?: () => void;
    children: unknown;
  }) => {
    mockModal.onDismiss = onDismiss;
    mockModal.onRequestClose = onRequestClose;
    return visible ? children : null;
  },
}));

const mockStore = {
  selectedAgentId: null,
  searchMode: 'fast',
  threadMode: 'chat',
  pinnedConnector: null as { id: string; label: string } | null,
  customSystemPrompt: null,
  enabledTools: { research: true, search: false },
  setSearchMode: jest.fn(),
  setThreadMode: jest.fn(),
  setPinnedConnector: jest.fn(),
  toggleTool: jest.fn(),
};
let mockConnectors: { identifier: string; title: string }[] = [];
let mockShowsDepth = false;
jest.mock('@gruenerator/chat', () => ({
  useAgentStore: (select: (s: typeof mockStore) => unknown) => select(mockStore),
  animalSvgXml: () => '<svg viewBox="0 0 120 120"></svg>',
  COMPOSER_MODES: [
    { mode: 'chat', label: 'Chat', icon: 'chat' },
    { mode: 'eigener', label: 'Eigener Chat', icon: 'custom' },
  ],
  COMPOSER_MODES_TITLE: 'Rollen',
  COMPOSER_TOOLS: [
    { kind: 'toggle', key: 'research', label: 'Websuche', icon: 'globe' },
    { kind: 'once', mention: 'deepresearch', label: 'Tiefenrecherche', icon: 'research' },
    { kind: 'toggle', key: 'search', label: 'Dokumentensuche', icon: 'document' },
  ],
  SEARCH_DEPTHS: [
    { mode: 'fast', label: 'Schnell', description: 'Kurz', icon: 'fast' },
    { mode: 'deep', label: 'Tief', description: 'Lang', icon: 'deep' },
  ],
  showsSearchDepth: () => mockShowsDepth,
  quickSkillMentionables: () => [{ mention: 'presse', title: 'Pressemitteilung' }],
  functionMentionables: () => [{ mention: 'umfragen', title: 'Umfragen' }],
  connectorMentionables: () => mockConnectors,
  connectorId: (c: { identifier: string }) => c.identifier.slice(4),
  resolveMentionable: (mention: string) => ({ mention, title: mention }),
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../hooks/agents/useUserLibrary', () => ({ useUserLibrary: () => ({ items: [] }) }));
jest.mock('../../hooks/useAccessibilityPreferences', () => ({ useReduceMotion: () => false }));

const mockModel = {
  animals: [
    { id: 'fuchs', modelId: 'auto', name: 'Ausgewogen', figure: 'fuchs' },
    { id: 'hase', modelId: 'speed', name: 'Speed', figure: 'hase' },
  ],
  active: { id: 'fuchs', name: 'Ausgewogen' },
  setSelectedModel: jest.fn(),
  saveReasoning: jest.fn(),
  reasoning: {
    key: 'medium:balanced',
    level: { value: 'auto' } as { value: string; label: string } | null,
    levels: [
      { value: 'off', label: 'Kurz', description: 'Ohne', recommended: false },
      { value: 'auto', label: 'Automatisch', description: 'Je nach Frage', recommended: true },
    ],
  },
};
jest.mock('../../hooks/useMentionablesSync', () => ({
  useMentionCatalog: (read: () => unknown) => read(),
}));
jest.mock('../../hooks/useModelChoice', () => ({ useModelChoice: () => mockModel }));

const onDismissed = jest.fn();
const onInsertMention = jest.fn();
type MenuProps = Partial<ComponentProps<typeof ComposerPlusMenu>>;

function Harness(props: MenuProps) {
  const [visible, setVisible] = useState(true);
  return (
    <ComposerPlusMenu
      visible={visible}
      anchor={{ x: 28, y: 645, width: 44, height: 44 }}
      onClose={() => setVisible(false)}
      onDismissed={onDismissed}
      showModel={false}
      onInsertMention={onInsertMention}
      {...props}
    />
  );
}
const tap = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'ios';
  mockConnectors = [];
  mockShowsDepth = false;
  mockStore.pinnedConnector = null;
  mockModel.reasoning.level = { value: 'auto', label: 'Automatisch' };
});

describe('ComposerPlusMenu actions', () => {
  it('on iOS opens the picker only after the menu is gone, and leaves the field alone', async () => {
    const onPickFile = jest.fn();
    await render(<Harness onPickFile={onPickFile} />);
    await tap('Dateien');
    // Presenting the picker while the Modal is there is the call iOS swallows,
    // leaving expo-document-picker stuck "in progress".
    expect(onPickFile).not.toHaveBeenCalled();

    await act(() => mockModal.onDismiss?.());
    expect(onPickFile).toHaveBeenCalledTimes(1);
    expect(onDismissed).toHaveBeenCalledWith(false);
  });

  it('on Android opens the picker as soon as the menu closes', async () => {
    Platform.OS = 'android';
    const onPickFile = jest.fn();
    await render(<Harness onPickFile={onPickFile} />);
    await tap('Dateien');
    expect(onPickFile).toHaveBeenCalledTimes(1);
  });

  it('inserts a recipe and gives the focus back', async () => {
    await render(<Harness />);
    await tap('Rezepte');
    await tap('Pressemitteilung');
    await act(() => mockModal.onDismiss?.());
    expect(onInsertMention).toHaveBeenCalledWith(expect.objectContaining({ mention: 'presse' }));
    expect(onDismissed).toHaveBeenCalledWith(true);
  });

  it('gives the focus back after a tap beside the card', async () => {
    await render(<Harness />);
    await tap('Menü schließen');
    await act(() => mockModal.onDismiss?.());
    expect(onDismissed).toHaveBeenCalledWith(true);
  });
});

describe('ComposerPlusMenu entries', () => {
  it('drops what the composer has no handler for', async () => {
    await render(<Harness />);
    expect(screen.queryByRole('button', { name: 'Kamera' })).toBeNull();
    await tap('Mehr');
    expect(screen.queryByRole('button', { name: 'Dokumente' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Konnektoren' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Recherchetiefe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Modell' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tiefenrecherche' })).toBeTruthy();
  });

  it('shows Recherchetiefe where the agent searches', async () => {
    mockShowsDepth = true;
    await render(<Harness />);
    await tap('Mehr');
    await tap('Recherchetiefe');
    await tap('Tief');
    expect(mockStore.setSearchMode).toHaveBeenCalledWith('deep');
  });

  it('switches a tool once per tap and stays open', async () => {
    await render(<Harness />);
    await tap('Mehr');
    const web = screen.getByRole('switch', { name: 'Websuche' });
    expect(web.props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(web);
    expect(mockStore.toggleTool.mock.calls).toEqual([['research']]);
    expect(screen.getByRole('switch', { name: 'Dokumentensuche' })).toBeTruthy();
  });

  it('unpins the pinned connector', async () => {
    mockConnectors = [{ identifier: 'mcp:tally', title: 'Tally' }];
    mockStore.pinnedConnector = { id: 'tally', label: 'Tally' };
    await render(<Harness />);
    await tap('Mehr');
    await tap('Konnektoren');
    await tap('Tally');
    expect(mockStore.setPinnedConnector).toHaveBeenCalledWith(null);
  });
});

describe('ComposerPlusMenu model rows, where there is no model button', () => {
  it('picks a model', async () => {
    await render(<Harness showModel />);
    await tap('Mehr');
    await tap('Modell');
    await tap('Speed');
    expect(mockModel.setSelectedModel).toHaveBeenCalledWith('speed');
  });

  it('saves the picked level under the key of the selected model', async () => {
    await render(<Harness showModel />);
    await tap('Mehr');
    await tap('Nachdenken');
    await tap('Kurz');
    expect(mockModel.saveReasoning).toHaveBeenCalledWith('medium:balanced', 'off');
  });

  it('shows „Aus“ and opens nothing for a model that never thinks', async () => {
    mockModel.reasoning.level = null;
    await render(<Harness showModel />);
    await tap('Mehr');
    expect(screen.getByText('Aus')).toBeTruthy();
    await tap('Nachdenken');
    expect(screen.queryByText('Kurz')).toBeNull();
  });
});

describe('ComposerPlusMenu back', () => {
  it('goes from „Mehr“ to the menu, then closes', async () => {
    await render(<Harness />);
    await tap('Mehr');
    await act(() => mockModal.onRequestClose?.());
    expect(screen.getByRole('button', { name: 'Mehr' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Websuche' })).toBeNull();
    await act(() => mockModal.onRequestClose?.());
    expect(screen.queryByRole('button', { name: 'Mehr' })).toBeNull();
  });
});
