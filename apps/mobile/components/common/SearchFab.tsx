import { useState } from 'react';
import {
  Platform,
  StyleSheet,
  useColorScheme,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTabBarClearance } from '../../hooks/useTabBarClearance';
import { spacing } from '../../theme';
import { getSurfaceFab, type FabSurface } from '../../theme/toolTheme';
import { SearchField } from '../agentura/SearchField';

import { BottomComposerBar } from './BottomComposerBar';
import { Fab } from './Fab';

/**
 * iOS puts a page's search at the top of its list, scrolling with it (Mail,
 * Files, Settings); a round button over the content does not belong next to
 * UIKit's tab bar. Android keeps the button.
 */
const INLINE_SEARCH = Platform.OS === 'ios';

/**
 * The iOS half of a page's search: a field at the top of the scroll content.
 * Renders nothing elsewhere, where `SearchFab` is the search. Place it as the
 * first child of the page's ScrollView.
 */
export function PageSearchField({
  value,
  placeholder,
  onChange,
  style,
}: {
  value: string;
  placeholder: string;
  onChange: (query: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  if (!INLINE_SEARCH) return null;
  return (
    <View style={[styles.inline, style]}>
      <SearchField value={value} onChange={onChange} placeholder={placeholder} />
    </View>
  );
}

/**
 * A page's search as a round button bottom right (not on iOS, see
 * `PageSearchField`). Tapped, it opens the search
 * field where the Start tab's composer sits, focused, and filters as the
 * person types. Closed or left empty, it folds back into the button and the
 * search is reset. Place it as the last child of the screen's column.
 * `surface` colours it in the tone of the page's tiles.
 */
export function SearchFab({
  placeholder,
  accessibilityLabel,
  onChange,
  surface,
}: {
  surface?: FabSurface;
  placeholder: string;
  accessibilityLabel: string;
  onChange: (query: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const bottom = useTabBarClearance(spacing.small);
  const dark = useColorScheme() === 'dark';
  const tone = surface ? getSurfaceFab(surface, dark) : null;

  if (INLINE_SEARCH) return null;

  const close = () => {
    onChange('');
    setOpen(false);
  };

  if (!open) {
    return (
      <Fab
        icon="search"
        accessibilityLabel={accessibilityLabel}
        onPress={() => setOpen(true)}
        color={tone?.icon}
        style={[{ bottom }, tone && { backgroundColor: tone.background }]}
      />
    );
  }
  return (
    <BottomComposerBar
      placeholder={placeholder}
      submitAs="search"
      autoFocus
      onTextChange={onChange}
      onSend={() => false}
      onDismissEmpty={close}
      onClose={close}
    />
  );
}

const styles = StyleSheet.create({
  inline: { paddingBottom: spacing.small },
});
