import { type MenuAction } from '@expo/ui/community/menu';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useCallback, useRef } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, spacing, borderRadius, chatType } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';

import type { Theme } from '../../theme/colors';

/**
 * A `MenuAction[]` rendered as a sheet.
 *
 * The action lists in `menuActions.ts` stay exactly as they are — labels, order,
 * the destructive flag and the disabled state are decided once and covered by
 * `menuActions.vitest.ts`. Only the surface is ours.
 *
 * Why not `MenuView`, which those lists were written for: wrapped around a
 * drawer row it rendered to NOTHING on the device — every conversation vanished
 * from the list, with no error in the Metro log and none in logcat. Whether a
 * fresh native build fixes that is untested; a sheet is the surface that
 * demonstrably arrives, on new binaries and old ones alike.
 *
 * `MenuAction` is kept as the input type on purpose: if the native menu turns
 * out to work after a rebuild, swapping this back is a change of component, not
 * of data.
 *
 * The chosen action runs once the sheet is gone (`BottomSheet.onDismissed`),
 * not on the tap. On iOS a share sheet or alert presented while the Modal is
 * still sliding out finds no view controller to present from: `shareAsync`
 * rejected with "Cannot determine currently presented view controller" when a
 * chat sharepic was shared from this sheet (GlitchTip MOBILE-I).
 */
export const MenuActionSheet = memo(function MenuActionSheet({
  visible,
  theme,
  heading,
  actions,
  onSelect,
  onClose,
}: {
  visible: boolean;
  theme: Theme;
  /** What the menu is acting on — a conversation's name, say. */
  heading?: string;
  actions: MenuAction[];
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  // The call is bound at the tap, with that render's `onSelect`: many callers
  // derive `visible` from the item the menu acts on and clear it in `onClose`,
  // so the `onSelect` of a later render would act on nothing.
  const pending = useRef<(() => void) | null>(null);
  const runPending = useCallback(() => {
    const run = pending.current;
    pending.current = null;
    run?.();
  }, []);

  return (
    <BottomSheet visible={visible} onClose={onClose} onDismissed={runPending} padded>
      {heading ? (
        <Text style={[styles.heading, { color: theme.textSecondary }]} numberOfLines={1}>
          {heading}
        </Text>
      ) : null}
      {actions
        .filter((action) => action.attributes?.hidden !== true)
        .map((action) => {
          const destructive = action.attributes?.destructive === true;
          const disabled = action.attributes?.disabled === true;
          const checked = action.state === 'on';
          return (
            <Pressable
              key={action.id ?? action.title}
              disabled={disabled}
              onPress={() => {
                const id = action.id ?? action.title;
                pending.current = () => onSelect(id);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel={action.title}
              accessibilityState={{ disabled, ...(checked && { checked }) }}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? theme.surface : 'transparent' },
                disabled && styles.disabled,
              ]}
            >
              <Text
                style={[
                  styles.rowLabel,
                  { color: destructive ? colors.semantic.error : theme.text },
                ]}
              >
                {action.title}
              </Text>
              {checked && <Ionicons name="checkmark" size={18} color={colors.primary[600]} />}
            </Pressable>
          );
        })}
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  heading: {
    ...chatType.chatLabel,
    fontWeight: '700',
    paddingHorizontal: spacing.small,
    paddingBottom: spacing.xsmall,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.small,
    paddingHorizontal: spacing.small,
    borderRadius: borderRadius.medium,
  },
  disabled: {
    opacity: 0.4,
  },
  rowLabel: {
    ...chatType.chatBody,
  },
});
