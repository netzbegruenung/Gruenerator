import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { LoginPanel } from './LoginPanel';

jest.mock('../../services/auth', () => ({ login: jest.fn() }));
jest.mock('../../utils/navigation', () => ({ goHome: jest.fn() }));

describe('LoginPanel', () => {
  // VoiceOver read the chevron's icon-font glyph as part of the label
  // ("Weitere Anbieter, "), measured in the iOS Simulator (#6271).
  it('names the provider toggle by its text only, and follows its state', async () => {
    await render(<LoginPanel />);
    const toggle = screen.getByTestId('login-providers-toggle');
    expect(toggle.props.accessibilityLabel).toBe('Weitere Anbieter');

    await fireEvent.press(toggle);
    expect(screen.getByTestId('login-providers-toggle').props.accessibilityLabel).toBe(
      'Anbieter ausblenden'
    );
  });
});
