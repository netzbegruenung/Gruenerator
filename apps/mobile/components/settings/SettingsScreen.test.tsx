import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { SettingsRow } from './SettingsScreen';

// The row and the native switch inside it share the label; the row comes first.
const row = () => screen.getAllByRole('switch', { name: 'Instagram' })[0];

describe('SettingsRow', () => {
  it('toggles a switch when the row is tapped', async () => {
    const onChange = jest.fn();
    await render(
      <SettingsRow title="Instagram" control={{ kind: 'switch', value: true, onChange }} />
    );
    await fireEvent.press(row());
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('does not toggle a disabled switch through the row', async () => {
    const onChange = jest.fn();
    await render(
      <SettingsRow
        title="Instagram"
        control={{ kind: 'switch', value: true, onChange, disabled: true }}
      />
    );
    await fireEvent.press(row());
    expect(onChange).not.toHaveBeenCalled();
  });
});
