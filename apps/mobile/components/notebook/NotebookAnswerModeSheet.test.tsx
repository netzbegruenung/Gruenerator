import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { usePreferencesStore } from '../../stores/preferencesStore';
import { lightTheme } from '../../theme/colors';

import { NotebookAnswerModeSheet, useAnswerModeAccessory } from './NotebookAnswerModeSheet';

// The real registry, without the package barrel (its runtime half does not
// load under jest-expo).
jest.mock('@gruenerator/chat', () => ({
  ...jest.requireActual<object>('../../../../packages/chat/src/lib/notebookAnswerMode'),
  ...jest.requireActual<object>('../../../../packages/chat/src/lib/notebookDepth'),
}));
// The sheet's chrome (Modal + keyboard controller) is not what is under test.
jest.mock('../common/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: unknown }) =>
    visible ? children : null,
}));

beforeEach(() => {
  usePreferencesStore.setState({ notebookComposerMode: 'auto' });
});

describe('NotebookAnswerModeSheet', () => {
  it('lists the two modes, auto as the recommended one', async () => {
    await render(<NotebookAnswerModeSheet visible onClose={() => {}} theme={lightTheme} />);
    expect(screen.getByText('Magic Search')).toBeTruthy();
    expect(screen.getByText('Manuell')).toBeTruthy();
    expect(screen.queryByText('Chat')).toBeNull();
    expect(screen.queryByText('Präzision')).toBeNull();
    expect(screen.getByText('Empfohlen')).toBeTruthy();
  });

  it('stores the picked mode and closes', async () => {
    const onClose = jest.fn();
    await render(<NotebookAnswerModeSheet visible onClose={onClose} theme={lightTheme} />);

    await fireEvent.press(screen.getByText('Manuell'));

    expect(usePreferencesStore.getState().notebookComposerMode).toBe('manuell');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('useAnswerModeAccessory', () => {
  it('labels the chip with the short label, like web', async () => {
    const { result } = await renderHook(() => useAnswerModeAccessory(() => {}));
    expect(result.current.label).toBe('Magic');
  });

  it('shows the stored Manuell mode', async () => {
    usePreferencesStore.setState({ notebookComposerMode: 'manuell' });
    const { result } = await renderHook(() => useAnswerModeAccessory(() => {}));
    expect(result.current.label).toBe('Manuell');
  });
});
