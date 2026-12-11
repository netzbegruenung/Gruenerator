import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { darkTheme, lightTheme } from '../../theme/colors';

import { StudioSearchPill } from './StudioSearchPill';

jest.mock('../../hooks/useTheme', () => ({ useTheme: jest.fn() }));
const mockUseTheme = useTheme as unknown as jest.MockedFunction<typeof useTheme>;

describe('StudioSearchPill', () => {
  it('searches the Studio and reports what is typed', async () => {
    mockUseTheme.mockReturnValue(lightTheme);
    const onChange = jest.fn();
    await render(<StudioSearchPill value="" onChange={onChange} />);
    const field = screen.getByLabelText('Studio durchsuchen');
    expect(field.props.placeholder).toBe('Studio durchsuchen …');
    await fireEvent.changeText(field, 'Klima');
    expect(onChange).toHaveBeenCalledWith('Klima');
  });

  it('takes the dark theme instead of a white pill', async () => {
    mockUseTheme.mockReturnValue(darkTheme);
    await render(<StudioSearchPill value="" onChange={() => {}} />);
    const field = screen.getByLabelText('Studio durchsuchen');
    const pill = StyleSheet.flatten(field.parent?.props.style) as { backgroundColor?: string };
    expect(pill.backgroundColor).toBe(darkTheme.card);
    expect(pill.backgroundColor).not.toBe('#fff');
    expect((StyleSheet.flatten(field.props.style) as { color?: string }).color).toBe(
      darkTheme.text
    );
  });
});
