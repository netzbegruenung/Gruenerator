import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { useWindowDimensions } from 'react-native';

import { Shelf } from '../marketplace/showcase';

import { CenteredGreeting } from './CenteredGreeting';
import { wholeWords } from './wholeWords';

jest.mock('../../hooks/useLayout', () => ({ useLayout: () => ({ isTablet: false }) }));
// iOS largest accessibility size (AX5) is a font scale of about 3.1.
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 402, height: 874, scale: 3, fontScale: 3.1 }),
}));

describe('wholeWords', () => {
  it('gives each word of a short heading a line and lets the text shrink to fit', () => {
    expect(wholeWords('Landesverbände')).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
      android_hyphenationFrequency: 'full',
      textBreakStrategy: 'highQuality',
    });
    expect(wholeWords('Neu im Marktplatz').numberOfLines).toBe(3);
  });

  it('sets no line budget on long headings, which wrap between words', () => {
    expect(wholeWords('eins zwei drei vier fünf').numberOfLines).toBeUndefined();
    expect('numberOfLines' in wholeWords('eins zwei drei vier fünf')).toBe(false);
    // Without a line count, adjustsFontSizeToFit would do nothing, so it is not set.
    expect('adjustsFontSizeToFit' in wholeWords('eins zwei drei vier fünf')).toBe(false);
  });

  it('never turns text scaling off', () => {
    expect(wholeWords('Landesverbände')).not.toHaveProperty('allowFontScaling');
    expect(wholeWords('Landesverbände')).not.toHaveProperty('maxFontSizeMultiplier');
  });
});

describe('headings at the largest system text size', () => {
  it('runs the tests at font scale 3.1', async () => {
    let scale = 0;
    function Probe() {
      scale = useWindowDimensions().fontScale;
      return null;
    }
    await render(<Probe />);
    expect(scale).toBe(3.1);
  });

  it('keeps a shelf heading whole instead of breaking „Landesverbände“', async () => {
    await render(
      <Shelf title="Landesverbände" large>
        {null}
      </Shelf>
    );
    const heading = screen.getByRole('header', { name: 'Landesverbände' });
    expect(heading.props.numberOfLines).toBe(1);
    expect(heading.props.adjustsFontSizeToFit).toBe(true);
    expect(heading.props.minimumFontScale).toBeLessThan(1);
    expect(heading.props.allowFontScaling).not.toBe(false);
  });

  it('keeps the greeting whole and still capped', async () => {
    await render(<CenteredGreeting title="Developmentwochenende" />);
    const title = screen.getByText('Developmentwochenende');
    expect(title.props.numberOfLines).toBe(1);
    expect(title.props.adjustsFontSizeToFit).toBe(true);
  });
});
