import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { Text as MockText, View as MockView } from 'react-native';

import { UserMessage } from './UserMessage';

const mockBeginEdit = jest.fn();
let mockMayReplace = true;

jest.mock('../../../hooks/useTheme', () => ({ useTheme: () => ({}) }));
jest.mock('../chatAccent', () => ({ useChatAccent: () => null }));
jest.mock('../AttachmentUI', () => ({ MessageAttachmentUI: () => null }));
jest.mock('./BranchPicker', () => ({ BranchPicker: () => null }));
jest.mock('./MessageDaySeparator', () => ({ MessageDaySeparator: () => null }));
jest.mock('./useMayReplaceTurn', () => ({ useMayReplaceTurn: () => mockMayReplace }));

jest.mock('@assistant-ui/react-native', () => ({
  useAui: () => ({ composer: { beginEdit: mockBeginEdit } }),
  useAuiState: () => false,
  MessagePrimitive: {
    Root: ({ children }: { children?: unknown }) => <MockView>{children as never}</MockView>,
    Attachments: () => null,
    Parts: ({ components }: { components: { Text: (p: { text: string }) => unknown } }) => (
      <MockText>{components.Text({ text: 'Hallo, wie geht es dir?' }) as never}</MockText>
    ),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockMayReplace = true;
});

describe('UserMessage', () => {
  it('does not replace the message text with an accessibility label', async () => {
    const view = await render(<UserMessage />);
    const bubble = view.getByTestId('chat-message-edit');
    expect(bubble.props.accessibilityLabel).toBeUndefined();
    expect(view.getByText('Hallo, wie geht es dir?')).toBeTruthy();
  });

  it('offers editing as an accessibility action that starts the edit', async () => {
    const view = await render(<UserMessage />);
    const bubble = view.getByTestId('chat-message-edit');
    expect(bubble.props.accessibilityActions).toEqual([
      { name: 'edit', label: 'Nachricht bearbeiten' },
    ]);
    await fireEvent(bubble, 'accessibilityAction', { nativeEvent: { actionName: 'edit' } });
    expect(mockBeginEdit).toHaveBeenCalledTimes(1);
  });

  it("offers no edit action for a teammate's turn", async () => {
    mockMayReplace = false;
    const view = await render(<UserMessage />);
    expect(view.getByTestId('chat-message-edit').props.accessibilityActions).toBeUndefined();
  });
});
