import { StyleSheet, Text, View, useColorScheme, type LayoutChangeEvent } from 'react-native';

import { useLayout } from '../../hooks/useLayout';
import { darkTheme, lightTheme, spacing, HEADING_FONT_BOLD } from '../../theme';

import { wholeWords } from './wholeWords';

/**
 * Largest text scale the greeting follows. 28 pt x 1.5 = 42 pt is still 2.5 times the
 * 17 pt body; uncapped, a name of one long word broke mid-word at 200 %
 * ("Developme nt!", iOS AX2, #6271).
 */
export const GREETING_MAX_FONT_SCALE = 1.5;

/** The large centred greeting above a docked composer — the start page's
 *  „Hallo …“ and a notebook's „Berlin / Was möchtest du wissen?“. */
export function CenteredGreeting({
  title,
  subtitle,
  onTitleLayout,
}: {
  title: string;
  subtitle?: string;
  onTitleLayout?: (event: LayoutChangeEvent) => void;
}) {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  const { isTablet } = useLayout();
  return (
    <View style={styles.hero}>
      <Text
        maxFontSizeMultiplier={GREETING_MAX_FONT_SCALE}
        style={[styles.greeting, isTablet && styles.greetingWide, { color: theme.text }]}
        onLayout={onTitleLayout}
        {...wholeWords(title)}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          maxFontSizeMultiplier={GREETING_MAX_FONT_SCALE}
          style={[styles.greeting, isTablet && styles.greetingWide, { color: theme.textSecondary }]}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.large,
  },
  greeting: {
    fontFamily: HEADING_FONT_BOLD,
    fontSize: 28,
    textAlign: 'center',
  },
  greetingWide: {
    fontSize: 32,
  },
});
