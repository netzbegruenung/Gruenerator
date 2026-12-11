import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, useColorScheme } from 'react-native';

import { darkTheme } from '../../theme/colors';

import { StudioSearchPill } from './StudioSearchPill';

// useTheme reads the same hook, so one mock switches both.
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: jest.fn(() => 'light'),
}));
const mockScheme = useColorScheme as unknown as jest.MockedFunction<typeof useColorScheme>;

describe('StudioSearchPill', () => {
  it('searches the Studio and reports what is typed', async () => {
    mockScheme.mockReturnValue('light');
    const onChange = jest.fn();
    await render(<StudioSearchPill value="" onChange={onChange} />);
    const field = screen.getByLabelText('Studio durchsuchen');
    expect(field.props.placeholder).toBe('Studio durchsuchen …');
    expect(screen.queryByLabelText('Suche zurücksetzen')).toBeNull();
    await fireEvent.changeText(field, 'Klima');
    expect(onChange).toHaveBeenCalledWith('Klima');
  });

  it('clears the search with its own button', async () => {
    mockScheme.mockReturnValue('light');
    const onChange = jest.fn();
    await render(<StudioSearchPill value="Klima" onChange={onChange} />);
    await fireEvent.press(screen.getByLabelText('Suche zurücksetzen'));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('takes the dark theme instead of a white pill', async () => {
    mockScheme.mockReturnValue('dark');
    await render(<StudioSearchPill value="" onChange={() => {}} />);
    const field = screen.getByLabelText('Studio durchsuchen');
    const pill = StyleSheet.flatten(field.parent?.props.style) as { backgroundColor?: string };
    expect(pill.backgroundColor).toBe(darkTheme.card);
    expect((StyleSheet.flatten(field.props.style) as { color?: string }).color).toBe(
      darkTheme.text
    );
  });
});
