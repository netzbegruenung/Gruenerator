import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useSyncExternalStore as mockUseSyncExternalStore } from 'react';
import {
  Pressable as MockPressable,
  StyleSheet,
  Text as MockText,
  View as MockView,
} from 'react-native';

import { Composer } from './Composer';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView },
  Easing: { bezier: () => undefined },
}));
jest.mock('react-native-keyboard-controller', () => ({}));
jest.mock('react-native-worklets', () => ({}));
jest.mock('./GlassSurface', () => ({ GlassSurface: MockView }));
const mockRuntime = {
  text: '',
  sent: [] as string[],
  listeners: new Set<() => void>(),
  composer: {
    getState: () => ({ text: mockRuntime.text }),
    setText: (text: string) => {
      mockRuntime.text = text;
      mockRuntime.listeners.forEach((listener) => listener());
    },
    send: () => {
      mockRuntime.sent.push(mockRuntime.text);
      mockRuntime.composer.setText('');
    },
  },
};
jest.mock('@assistant-ui/react-native', () => ({
  useAui: () => mockRuntime,
  useAuiState: (select: (s: unknown) => unknown) =>
    mockUseSyncExternalStore(
      (listener) => {
        mockRuntime.listeners.add(listener);
        return () => mockRuntime.listeners.delete(listener);
      },
      () => select({ thread: { isRunning: false }, composer: { text: mockRuntime.text } })
    ),
  ComposerPrimitive: { Root: MockView, Attachments: () => null },
}));
const mockAnswerOpenCard = jest.fn<() => boolean>(() => false);
jest.mock('@gruenerator/chat', () => ({
  detectMention: jest.requireActual<{ detectMention: unknown }>(
    '../../../../packages/chat/src/lib/mentionDetection'
  ).detectMention,
  answerOpenCard: () => mockAnswerOpenCard(),
}));
jest.mock('../../hooks/useAccessibilityPreferences', () => ({}));
jest.mock('../../hooks/useLayout', () => ({ useContentColumn: () => ({}) }));
const mockMentionsWanted = jest.fn<(wanted: boolean) => void>();
jest.mock('../../hooks/useMentionablesSync', () => ({
  useMentionablesSync: (wanted: boolean) => mockMentionsWanted(wanted),
}));
jest.mock('../../hooks/useSpeechToText', () => ({
  useSpeechToText: () => ({ isListening: false, toggle: () => {} }),
}));
jest.mock('../../services/documentPicker', () => ({}));
jest.mock('../chat/AttachmentUI', () => ({}));
jest.mock('../chat/ComposerPlusMenu', () => ({}));
jest.mock('../chat/DocumentBrowserSheet', () => ({ DocumentBrowserSheet: () => null }));
jest.mock('../chat/MentionPickerSheet', () => ({
  MentionPickerSheet: ({ onAttach }: { onAttach: (files: unknown[]) => void }) => (
    <MockPressable accessibilityLabel="Zwei Dateien" onPress={() => onAttach(['a', 'b'])} />
  ),
}));
jest.mock('../chat/MentionSuggestions', () => ({
  MentionSuggestions: ({ query }: { query: string }) => (
    <MockText>{`Vorschläge:${query}`}</MockText>
  ),
}));
jest.mock('../chat/ModelButton', () => ({}));
jest.mock('../chat/ModelSheet', () => ({}));
jest.mock('./SettingsTwoIcon', () => ({}));

const field = () => screen.getByLabelText('Nachricht eingeben');
const type = (text: string, end = text.length) =>
  fireEvent(field(), 'change', { nativeEvent: { text, selection: { start: end, end } } });
const caret = (end: number) =>
  fireEvent(field(), 'selectionChange', { nativeEvent: { selection: { start: end, end } } });

describe('Composer on iOS', () => {
  it('suggests mentions for the character just typed, before its caret event', async () => {
    await render(<Composer variant="bar" onSubmit={() => {}} />);
    await type('@');
    expect(screen.getByText('Vorschläge:')).toBeTruthy();

    // Fast typing: the caret events of both keys arrive after the second text.
    await type('@p');
    await caret(1);
    await caret(2);
    expect(screen.getByText('Vorschläge:p')).toBeTruthy();
  });

  it('does not reopen the list when the caret only moves into a mention', async () => {
    await render(<Composer variant="bar" onSubmit={() => {}} />);
    await type('@presse Hallo');
    await caret(4);
    expect(screen.queryByText(/Vorschläge/)).toBeNull();
  });

  it.each(['bar', 'card'] as const)('grows the %s field with its text', async (variant) => {
    await render(<Composer variant={variant} onSubmit={() => {}} />);
    const layout = (width: number, height: number) => ({
      nativeEvent: { layout: { x: 0, y: 0, width, height } },
    });
    await fireEvent(field(), 'layout', layout(200, 40));
    await type('H\n\nA');

    const mirror = screen.getByTestId('composer-draft-mirror', { includeHiddenElements: true });
    expect(mirror.props.children).toBe('H\n\nA\u200b');
    expect(StyleSheet.flatten(mirror.props.style)).toMatchObject({ width: 200 });

    await fireEvent(mirror, 'layout', layout(200, 105));
    expect(StyleSheet.flatten(field().props.style)).toMatchObject({ minHeight: 105 });
  });
});

describe('Composer mention catalogue', () => {
  it('waits for the first touch where a chat is only started', async () => {
    await render(<Composer variant="bar" onSubmit={() => {}} />);
    expect(mockMentionsWanted).toHaveBeenLastCalledWith(false);
    await fireEvent(field(), 'focus');
    expect(mockMentionsWanted).toHaveBeenLastCalledWith(true);
    await fireEvent(field(), 'blur');
    expect(mockMentionsWanted).toHaveBeenLastCalledWith(true);
  });

  it('loads with a thread, whose messages resolve their agents from it', async () => {
    await render(<Composer binding="runtime" variant="bar" />);
    expect(mockMentionsWanted).toHaveBeenLastCalledWith(true);
  });
});

describe('Composer draft hand-off', () => {
  it('hands the draft over with everything picked, in one call', async () => {
    const onAttach = jest.fn();
    const onSubmit = jest.fn<() => void>();
    await render(
      <Composer variant="bar" showActionSheet onSubmit={onSubmit} onAttach={onAttach} />
    );
    await type('Fass das zusammen ');
    await fireEvent.press(screen.getByLabelText('Zwei Dateien'));
    expect(onAttach.mock.calls).toEqual([[['a', 'b'], 'Fass das zusammen ']]);
    // Moved, not copied, and never sent.
    expect(screen.queryByLabelText('Senden')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('takes over text that a screen writes into the thread composer', async () => {
    mockRuntime.text = '';
    mockRuntime.sent = [];
    await render(<Composer binding="runtime" variant="bar" />);
    expect(screen.queryByLabelText('Senden')).toBeNull();
    await act(async () => mockRuntime.composer.setText('Vorbelegt '));
    expect(mockRuntime.sent).toEqual([]);

    await fireEvent.press(screen.getByLabelText('Senden'));
    expect(mockRuntime.sent).toEqual(['Vorbelegt']);
    expect(screen.queryByLabelText('Senden')).toBeNull();
  });

  it('gives the text to an open card instead of sending it', async () => {
    mockRuntime.text = '';
    mockRuntime.sent = [];
    await render(<Composer binding="runtime" variant="bar" />);
    await act(async () => mockRuntime.composer.setText('lieber um 20 Uhr'));
    mockAnswerOpenCard.mockImplementationOnce(() => {
      mockRuntime.composer.setText('');
      return true;
    });

    await fireEvent.press(screen.getByLabelText('Senden'));
    expect(mockRuntime.sent).toEqual([]);
    expect(screen.queryByLabelText('Senden')).toBeNull();
  });
});
