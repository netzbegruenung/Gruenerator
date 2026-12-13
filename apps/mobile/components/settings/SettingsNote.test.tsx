import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { SettingsNote } from './SettingsNote';

describe('SettingsNote', () => {
  it('renders its text', async () => {
    await render(<SettingsNote>Ein Hinweis</SettingsNote>);
    expect(screen.getByText('Ein Hinweis')).toBeTruthy();
  });

  it('renders nothing for a missing text', async () => {
    await render(<SettingsNote>{null}</SettingsNote>);
    expect(screen.toJSON()).toBeNull();
  });
});
