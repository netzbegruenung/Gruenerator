import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useReduceMotion } from '../../hooks/useAccessibilityPreferences';
import { greetingShift } from '../chat/plusMenuLayout';
import { CenteredGreeting } from '../common/CenteredGreeting';

const MOVE = { duration: 320, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };

/**
 * The start page's greeting, moving up for the composer's plus menu — or out of
 * sight where there is no room left above it.
 */
export function YieldingGreeting({
  title,
  cardTop,
}: {
  title: string;
  /** Upper edge of the menu in window coordinates, `null` while it is closed. */
  cardTop: number | null;
}) {
  const reduceMotion = useReduceMotion();
  const area = useRef<ViewInstance>(null);
  const [text, setText] = useState({ top: 0, bottom: 0 });
  const shift = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    const moveTo = (to: number | null) => {
      opacity.set(withTiming(to === null ? 0 : 1, { duration: 160 }));
      if (to !== null) shift.set(reduceMotion ? to : withTiming(to, MOVE));
    };
    if (cardTop === null) {
      moveTo(0);
      return;
    }
    // The outer view: the greeting's own position includes the shift.
    area.current?.measureInWindow((_x, y) =>
      moveTo(
        greetingShift({
          cardTop,
          textTop: y + text.top,
          textBottom: y + text.bottom,
          topLimit: y,
        })
      )
    );
  }, [cardTop, text, reduceMotion, shift, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: shift.get() }],
  }));

  return (
    <View ref={area} style={styles.flex} collapsable={false}>
      <Animated.View style={[styles.flex, style]}>
        <CenteredGreeting
          title={title}
          onTitleLayout={(e) => {
            const { y, height } = e.nativeEvent.layout;
            setText({ top: y, bottom: y + height });
          }}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
