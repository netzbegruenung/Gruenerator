import { type SiteStatus } from '@gruenerator/contracts';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, colors, spacing } from '../../theme';
import { useSurfaceStyles } from '../common/ListRow';

import { SiteStatusPill } from './SiteStatusPill';

export interface SiteAction {
  icon: IoniconsIconName;
  label: string;
  onPress: () => void;
  /** The filled one: „Bearbeiten“. */
  primary?: boolean;
  disabled?: boolean;
  loading?: boolean;
}

/**
 * Name, address and state of a site, then its three main actions in one row, as Contacts and
 * Wallet put them under a header. The address is shown once, shortened in the middle so the
 * path survives, and selectable for copying.
 */
export function SiteHeader({
  title,
  address,
  status,
  statusLabel,
  project,
  actions,
}: {
  title: string;
  address: string;
  status: SiteStatus;
  statusLabel: string;
  project: string | null;
  actions: readonly SiteAction[];
}) {
  const theme = useTheme();
  const { card } = useSurfaceStyles();
  return (
    <View style={styles.root}>
      <View style={styles.text}>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          {title}
        </Text>
        <Text
          style={[styles.address, { color: theme.textSecondary }]}
          numberOfLines={1}
          ellipsizeMode="middle"
          selectable
        >
          {address}
        </Text>
        <View style={styles.meta}>
          <SiteStatusPill status={status} label={statusLabel} />
          {project ? (
            <Text style={[styles.project, { color: theme.textSecondary }]} numberOfLines={1}>
              Projekt: {project}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        {actions.map((action) => {
          const fg = action.primary ? colors.white : colors.primary[600];
          return (
            <Pressable
              key={action.label}
              onPress={action.onPress}
              disabled={action.disabled || action.loading}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              accessibilityState={{ disabled: !!action.disabled, busy: !!action.loading }}
              style={({ pressed }) => [
                styles.action,
                action.primary ? { backgroundColor: colors.primary[600] } : card,
                pressed && styles.pressed,
                action.disabled && styles.disabled,
              ]}
            >
              {action.loading ? (
                <ActivityIndicator size="small" color={fg} />
              ) : (
                <Ionicons name={action.icon} size={22} color={fg} />
              )}
              <Text style={[styles.actionLabel, { color: fg }]} numberOfLines={1}>
                {action.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.medium },
  text: { gap: 4 },
  title: { fontFamily: HEADING_FONT_BOLD, fontSize: 24, lineHeight: 28 },
  address: { fontFamily: BODY_FONT, fontSize: 15 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsmall, marginTop: 4 },
  project: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 13 },
  actions: { flexDirection: 'row', gap: spacing.xsmall },
  action: {
    flex: 1,
    minHeight: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: borderRadius.large,
    borderCurve: 'continuous',
  },
  actionLabel: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
