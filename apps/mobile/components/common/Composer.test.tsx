import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text as MockText, View as MockView } from 'react-native';

import { Composer } from './Composer';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView },
  Easing: { bezier: () => undefined },
}));
jest.mock('react-native-keyboard-controller', () => ({}));
jest.mock('react-native-worklets', () => ({}));
jest.mock('./GlassSurface', () => ({ GlassSurface: MockView }));
jest.mock('@assistant-ui/react-native', () => ({}));
jest.mock('@gruenerator/chat', () => ({
  detectMention: jest.requireActual<{ detectMention: unknown }>(
    '../../../../packages/chat/src/lib/mentionDetection'
  ).detectMention,
}));
jest.mock('../../hooks/useAccessibilityPreferences', () => ({}));
jest.mock('../../hooks/useLayout', () => ({ useContentColumn: () => ({}) }));
jest.mock('../../hooks/useMentionablesSync', () => ({ useMentionablesSync: () => {} }));
jest.mock('../../hooks/useSpeechToText', () => ({
  useSpeechToText: () => ({ isListening: false, toggle: () => {} }),
}));
jest.mock('../../services/documentPicker', () => ({}));
jest.mock('../chat/AttachmentUI', () => ({}));
jest.mock('../chat/ComposerPlusMenu', () => ({}));
jest.mock('../chat/DocumentBrowserSheet', () => ({ DocumentBrowserSheet: () => null }));
jest.mock('../chat/MentionPickerSheet', () => ({ MentionPickerSheet: () => null }));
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
