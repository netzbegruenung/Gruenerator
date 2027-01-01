import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, View as MockView } from 'react-native';

import { NotebookShelf } from './NotebookShelf';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView },
  FadeIn: { duration: () => undefined },
  FadeOut: { duration: () => undefined },
  LinearTransition: undefined,
}));
jest.mock('expo-haptics', () => ({ impactAsync: () => {}, ImpactFeedbackStyle: {} }));
jest.mock('./useNotebookShelves', () => ({ useNotebookShelves: () => ({ shelves: [] }) }));

type HostNode = { props: { style?: unknown }; parent: HostNode | null };

describe('NotebookShelf', () => {
  // At the largest text sizes „Neues erstellen" was pushed off the right edge of the
  // row; only its first letter showed (iOS AX5, #6271).
  it('lets „Neues erstellen" wrap under the heading', async () => {
    await render(<NotebookShelf onOpen={() => {}} onCreate={() => {}} onOwnActions={() => {}} />);
    const heading = screen.getByRole('header', { name: 'Deine Notebooks' }) as unknown as HostNode;
    const row = heading.parent;
    expect(StyleSheet.flatten(row?.props.style as never)).toMatchObject({
      flexDirection: 'row',
      flexWrap: 'wrap',
    });
  });
});
