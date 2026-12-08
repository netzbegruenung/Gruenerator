import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { Pressable, Text, View as MockView } from 'react-native';

import { BottomSheet } from './BottomSheet';

// The worklets runtime does not load under jest; the drag is not what this is about.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView, createAnimatedComponent: (c: unknown) => c },
  useSharedValue: (v: unknown) => ({ get: () => v, set: () => {} }),
  useAnimatedStyle: () => ({}),
  withSpring: (v: unknown) => v,
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const pan = {
    activeOffsetY: () => pan,
    onStart: () => pan,
    onUpdate: () => pan,
    onEnd: () => pan,
  };
  return {
    Gesture: { Pan: () => pan },
    GestureDetector: ({ children }: { children: unknown }) => children,
    GestureHandlerRootView: MockView,
  };
});
jest.mock('expo-haptics', () => ({ impactAsync: () => {}, ImpactFeedbackStyle: {} }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

type HostNode = { props: Record<string, unknown>; parent: HostNode | null };

describe('BottomSheet', () => {
  it('leaves its rows to VoiceOver instead of merging them into one element (#6271)', async () => {
    await render(
      <BottomSheet visible onClose={() => {}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Rollen">
          <Text>Rollen</Text>
        </Pressable>
      </BottomSheet>
    );

    // On iOS an accessible element hides everything inside it: the settings sheet
    // read as one element, „Schließen, Einstellungen, Dein Friend, Rollen, …".
    const row = screen.getByRole('button', { name: 'Rollen' }) as unknown as HostNode;
    const accessibleAncestors: unknown[] = [];
    for (let node = row.parent; node; node = node.parent) {
      if (node.props.accessible === true) accessibleAncestors.push(node.props);
    }
    expect(accessibleAncestors).toEqual([]);
  });
});
