import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';

import { useTabBarClearance } from '../../hooks/useTabBarClearance';
import { useTabSearchStore } from '../../stores/tabSearchStore';
import { spacing } from '../../theme';
import { getSurfaceFab, type FabSurface } from '../../theme/toolTheme';
import { HAS_SEARCH_ACCESSORY } from '../navigation/NativeTabBar';

import { BottomComposerBar } from './BottomComposerBar';
import { Fab } from './Fab';

/**
 * A page's search as a round button bottom right. Tapped, it opens the search
 * field where the Start tab's composer sits, focused, and filters as the
 * person types. Closed or left empty, it folds back into the button and the
 * search is reset. Place it as the last child of the screen's column.
 * `surface` colours it in the tone of the page's tiles.
 *
 * On iOS 26 the tab bar's „Suche" accessory takes the button's place: a tap
 * there opens the field of the page in front (`tabSearchStore`).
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
  const focused = useIsFocused();
  const setSearchOpen = useTabSearchStore((s) => s.setSearchOpen);
  // Only the page in front answers the accessory; the other tab's page stays mounted.
  useEffect(() => {
    if (!focused) return;
    return useTabSearchStore.subscribe((state, prev) => {
      if (state.requestId !== prev.requestId) setOpen(true);
    });
  }, [focused]);

  useEffect(() => {
    if (focused) setSearchOpen(open);
  }, [focused, open, setSearchOpen]);

  const close = () => {
    onChange('');
    setOpen(false);
  };

  if (!open) {
    if (HAS_SEARCH_ACCESSORY) return null;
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
