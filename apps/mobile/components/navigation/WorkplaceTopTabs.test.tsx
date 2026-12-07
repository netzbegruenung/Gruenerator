import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { type SharedValue } from 'react-native-reanimated';

import { GlassTopTabs, WORKPLACE_TABS } from './WorkplaceTopTabs';

// The animated text host renders without children under the Reanimated test
// setup; the plain host keeps what this test reads, the props on the label.
jest.mock('react-native-reanimated', () => {
  const { Text, View } = jest.requireActual<{ Text: unknown; View: unknown }>('react-native');
  return {
    __esModule: true,
    default: { Text, View },
    interpolate: () => 0,
    interpolateColor: () => '#000',
    useAnimatedStyle: () => ({}),
  };
});

const progress = { get: () => 0, value: 0 } as unknown as SharedValue<number>;

describe('GlassTopTabs', () => {
  it('caps the label text scale so the capsule does not clip at accessibility sizes', async () => {
    const view = await render(
      <GlassTopTabs tabs={WORKPLACE_TABS} progress={progress} active="chat" onSelect={jest.fn()} />
    );
    for (const tab of WORKPLACE_TABS) {
      const scale = view.getByText(tab.label).props.maxFontSizeMultiplier as unknown;
      expect(scale).toEqual(expect.any(Number));
      expect(scale).toBeLessThanOrEqual(1.5);
    }
  });
});
