import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  useColorScheme,
  View,
  type ColorValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useReduceTransparency } from '../../hooks/useAccessibilityPreferences';
import { useTheme } from '../../hooks/useTheme';

/**
 * A floating control surface: Liquid Glass where there is some, blur before
 * iOS 26, a raised card on Android or with „Transparenz reduzieren“. Only for
 * the functional layer — bars and buttons floating over content — never for
 * content itself (see docs/CLAUDE-expo.md › iOS 26).
 *
 * `tintColor` tints the glass for the one prominent action of a view; the
 * fallbacks fill with it.
 */
export function GlassSurface({
  style,
  tintColor,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  tintColor?: ColorValue;
  children: ReactNode;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const reduceTransparency = useReduceTransparency();
  if (Platform.OS !== 'ios' || reduceTransparency) {
    return (
      <View style={[style, styles.raised, { backgroundColor: tintColor ?? theme.card }]}>
        {children}
      </View>
    );
  }
  if (isLiquidGlassAvailable()) {
    return (
      <GlassView style={style} tintColor={tintColor} isInteractive>
        {children}
      </GlassView>
    );
  }
  return (
    <BlurView
      intensity={60}
      tint={dark ? 'dark' : 'light'}
      style={[
        style,
        styles.raised,
        {
          overflow: 'hidden',
          backgroundColor: tintColor ?? (dark ? 'rgba(30,30,30,0.8)' : 'rgba(255,255,255,0.8)'),
        },
      ]}
    >
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  raised: {
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
