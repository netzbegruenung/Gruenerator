import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { type SharedValue } from 'react-native-reanimated';

import { GlassTopTabs } from './GlassTopTabs';

import type { Insets, ViewStyle } from 'react-native';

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

const TABS = [
  { id: 'chat', label: 'Chat' },
  { id: 'overview', label: 'Übersicht' },
] as const;

const progress = { get: () => 0, value: 0 } as unknown as SharedValue<number>;

describe('GlassTopTabs', () => {
  it('caps the label text scale so the capsule does not clip at accessibility sizes', async () => {
    const view = await render(
      <GlassTopTabs tabs={TABS} progress={progress} active="chat" onSelect={jest.fn()} />
    );
    for (const tab of TABS) {
      const scale = view.getByText(tab.label).props.maxFontSizeMultiplier as unknown;
      expect(scale).toEqual(expect.any(Number));
      expect(scale).toBeLessThanOrEqual(1.5);
    }
  });

  it('gives every tab a touch target of at least 44 pt (#6271)', async () => {
    const view = await render(
      <GlassTopTabs tabs={TABS} progress={progress} active="chat" onSelect={jest.fn()} />
    );
    for (const tab of view.getAllByRole('tab')) {
      const slop = tab.props.hitSlop as Insets;
      const style = [tab.props.style].flat(Infinity) as ViewStyle[];
      const padding = style.reduce((sum, s) => sum + Number(s?.paddingVertical ?? 0), 0);
      // The label's font size is the least a line can be; its real line is taller.
      const height = 2 * padding + 15;
      expect(height + (slop.top ?? 0) + (slop.bottom ?? 0)).toBeGreaterThanOrEqual(44);
    }
  });
});
