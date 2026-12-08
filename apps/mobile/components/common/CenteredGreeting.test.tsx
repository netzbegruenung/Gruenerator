import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { CenteredGreeting, GREETING_MAX_FONT_SCALE } from './CenteredGreeting';

jest.mock('../../hooks/useLayout', () => ({ useLayout: () => ({ isTablet: false }) }));

describe('CenteredGreeting', () => {
  // Uncapped, a one-word name broke mid-word at 200 % ("Developme nt!", #6271).
  it('caps title and subtitle at the greeting scale', async () => {
    await render(
      <CenteredGreeting title="Guten Tag, Development!" subtitle="Was möchtest du wissen?" />
    );
    expect(screen.getByText('Guten Tag, Development!').props.maxFontSizeMultiplier).toBe(
      GREETING_MAX_FONT_SCALE
    );
    expect(screen.getByText('Was möchtest du wissen?').props.maxFontSizeMultiplier).toBe(
      GREETING_MAX_FONT_SCALE
    );
  });

  it('still lets the greeting grow to twice the 17 pt body text', () => {
    expect(28 * GREETING_MAX_FONT_SCALE).toBeGreaterThanOrEqual(17 * 2);
  });
});
