import { Ionicons } from '@react-native-vector-icons/ionicons';
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { useReduceMotion } from '../../hooks/useAccessibilityPreferences';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';

const SLIDE = LinearTransition.duration(320).easing(Easing.bezier(0.2, 0.9, 0.3, 1).factory());

/** What is below an opening row slides along; with reduced motion it is just there. */
export function useSlide() {
  return useReduceMotion() ? undefined : SLIDE;
}

/** A row of a friend's card: its title, a tap opens the rest. */
export function FriendRow({
  title,
  open,
  onToggle,
  first = false,
  optional = false,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  first?: boolean;
  /** Comes and goes with a setting: fades in once the others have made room. */
  optional?: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const still = useReduceMotion();
  const slide = useSlide();

  return (
    <Animated.View
      layout={slide}
      entering={optional && !still ? FadeIn.delay(120).duration(200) : undefined}
      exiting={optional && !still ? FadeOut.duration(100) : undefined}
      style={[styles.row, !first && styles.line, { borderColor: theme.border }]}
    >
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Animated.View
          style={{
            transform: [{ rotate: open ? '180deg' : '0deg' }],
            transitionProperty: 'transform',
            transitionDuration: still ? 0 : 300,
          }}
        >
          <Ionicons name="chevron-down" size={20} color={theme.textSecondary} />
        </Animated.View>
      </Pressable>
      {open && (
        <Animated.View
          entering={still ? undefined : FadeIn.duration(220)}
          exiting={still ? undefined : FadeOut.duration(150)}
          style={styles.body}
        >
          {children}
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Clipped, so an opening body grows out of the row instead of lying over the next.
  row: { overflow: 'hidden', marginHorizontal: -18, paddingHorizontal: 18 },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  head: {
    minHeight: 60,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: { opacity: 0.6 },
  title: { flex: 1, fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700', lineHeight: 22 },
  body: { paddingTop: 2, paddingBottom: 18 },
});
