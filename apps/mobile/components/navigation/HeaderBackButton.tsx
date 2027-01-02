import { Ionicons } from '@react-native-vector-icons/ionicons';
import {
  Platform,
  Pressable,
  StyleSheet,
  useColorScheme,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '../../hooks/useTheme';

const IS_ANDROID = Platform.OS === 'android';

export const HEADER_BACK_ICON_SIZE = 26;
/** Grows the 26 pt chevron to a 46 pt touch target (Apple's minimum is 44 pt, #6271). */
export const HEADER_BACK_HIT_SLOP = 10;
/** Android's circle; with the hit slop well over Material's 48 dp. */
const CIRCLE = 40;
/** See-through, so the circle is a shade of whatever page it sits on, gradients included. */
const SHADE = {
  light: { ground: 'rgba(0, 0, 0, 0.08)', ripple: 'rgba(0, 0, 0, 0.1)' },
  dark: { ground: 'rgba(255, 255, 255, 0.14)', ripple: 'rgba(255, 255, 255, 0.16)' },
};

interface BackButtonProps {
  onPress: () => void;
  /** Where it leads, when that is not simply the page before. */
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The one back button of the app. iOS: the bare chevron, the system bar lays its glass
 * around it. Android: Material's arrow in a circle, as Android 16 draws it in its own
 * settings.
 */
export function BackButton({ onPress, label = 'Zurück', style }: BackButtonProps) {
  const theme = useTheme();
  const shade = SHADE[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return (
    <Pressable
      onPress={onPress}
      hitSlop={HEADER_BACK_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={label}
      android_ripple={{ color: shade.ripple }}
      style={[IS_ANDROID && styles.circle, IS_ANDROID && { backgroundColor: shade.ground }, style]}
    >
      <Ionicons
        name={IS_ANDROID ? 'arrow-back' : 'chevron-back'}
        size={IS_ANDROID ? 24 : HEADER_BACK_ICON_SIZE}
        color={theme.text}
      />
    </Pressable>
  );
}

/** `BackButton` as `headerLeft` of a native stack header. */
export function HeaderBackButton(props: Omit<BackButtonProps, 'style'>) {
  return <BackButton {...props} style={IS_ANDROID && styles.besideTitle} />;
}

const styles = StyleSheet.create({
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Material starts the title 72 dp from the edge: 16, the circle, this.
  besideTitle: { marginRight: 72 - 16 - CIRCLE },
});
