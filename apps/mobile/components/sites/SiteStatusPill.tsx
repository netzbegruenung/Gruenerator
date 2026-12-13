import { SITE_STATUS_LABEL, type SiteStatus } from '@gruenerator/contracts';
import {
  StyleSheet,
  Text,
  View,
  useColorScheme,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { BODY_FONT, colors } from '../../theme';

/** Live green, draft grey, hidden amber: the state at a glance, not as grey small print. */
function pillColours(status: SiteStatus, dark: boolean): { bg: string; fg: string } {
  if (status === 'published') {
    return dark
      ? { bg: colors.primary[900], fg: colors.primary[200] }
      : { bg: colors.primary[100], fg: colors.primary[800] };
  }
  if (status === 'hidden') {
    return dark ? { bg: '#3d2a05', fg: '#f5c451' } : { bg: '#fdf0d5', fg: '#8a5a00' };
  }
  return dark
    ? { bg: colors.grey[800], fg: colors.grey[200] }
    : { bg: colors.grey[100], fg: colors.grey[700] };
}

export function SiteStatusPill({
  status,
  label = SITE_STATUS_LABEL[status],
  style,
}: {
  status: SiteStatus;
  /** Defaults to the status name; the detail screen adds the date. */
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { bg, fg } = pillColours(status, useColorScheme() === 'dark');
  return (
    <View style={[styles.pill, { backgroundColor: bg }, style]}>
      <View style={[styles.dot, { backgroundColor: fg }]} />
      <Text style={[styles.label, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700' },
});
