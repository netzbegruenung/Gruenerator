import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type ViewInstance,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, colors, spacing } from '../../theme';

import { Fab } from './Fab';

export interface FabMenuItem {
  label: string;
  icon: IoniconsIconName;
  run: () => void;
}

/**
 * Android's plus with its menu, after Material's FAB menu: the button turns into a round
 * close button and its two to six actions stand right above it. Expo has no component for it.
 *
 * It opens in a `Modal`, so Android's back closes it, TalkBack stays inside and the veil
 * reaches over the header and the tab bar. That is why the button's place is measured.
 */
export function FabMenu({ items }: { items: FabMenuItem[] }) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const ground = isDark ? colors.secondary[800] : colors.secondary[100];
  const ink = isDark ? colors.secondary[50] : colors.secondary[900];
  const button = useRef<ViewInstance>(null);
  /** The button's lower edge on the screen while the menu is open. */
  const [bottomEdge, setBottomEdge] = useState<number | null>(null);
  const close = () => setBottomEdge(null);
  return (
    <>
      <Fab
        ref={button}
        icon="add"
        accessibilityLabel="Neu"
        onPress={() =>
          button.current?.measureInWindow((_x, y, _w, height) => setBottomEdge(y + height))
        }
      />
      <Modal
        visible={bottomEdge !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, styles.veil, { backgroundColor: theme.background }]}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Menü schließen"
          importantForAccessibility="no"
        />
        <View style={[styles.menu, { height: bottomEdge ?? 0 }]} pointerEvents="box-none">
          {items.map(({ label, icon, run }, index) => (
            <Animated.View
              key={label}
              // From the button upwards; Reanimated leaves it out with reduced motion.
              entering={FadeInDown.duration(160).delay((items.length - 1 - index) * 30)}
            >
              <Pressable
                onPress={() => {
                  close();
                  run();
                }}
                accessibilityRole="menuitem"
                android_ripple={{ color: colors.secondary[400] }}
                style={[styles.item, { backgroundColor: ground }]}
              >
                <Ionicons name={icon} size={24} color={ink} />
                <Text style={[styles.label, { color: ink }]}>{label}</Text>
              </Pressable>
            </Animated.View>
          ))}
          <Fab
            icon="close"
            accessibilityLabel="Menü schließen"
            onPress={close}
            color={colors.white}
            style={styles.close}
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  veil: { opacity: 0.8 },
  menu: {
    position: 'absolute',
    top: 0,
    left: spacing.medium,
    right: spacing.medium,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    gap: spacing.xxsmall,
  },
  item: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.large,
    borderRadius: 28,
    overflow: 'hidden',
  },
  label: { flexShrink: 1, fontFamily: BODY_FONT, fontWeight: '700', fontSize: 16 },
  // In the column instead of the corner, and round: Material's open state.
  close: {
    position: 'relative',
    right: 0,
    bottom: 0,
    marginTop: spacing.xxsmall,
    borderRadius: 28,
    backgroundColor: colors.secondary[600],
  },
});
