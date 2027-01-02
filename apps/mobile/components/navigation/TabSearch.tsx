import { Ionicons } from '@react-native-vector-icons/ionicons';
import { NativeTabs } from 'expo-router/native-tabs';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';

import { useTheme } from '../../hooks/useTheme';
import {
  type SearchTab,
  setTabQuery,
  TAB_SEARCH,
  useTabQuery,
  useTabSearchStore,
} from '../../stores/tabSearchStore';
import { BODY_FONT, borderRadius, spacing } from '../../theme';
import { GlassSurface } from '../common/GlassSurface';

function ClearButton({ tab }: { tab: SearchTab }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => {
        setTabQuery(tab, '');
        useTabSearchStore.setState({ typing: null });
      }}
      accessibilityRole="button"
      accessibilityLabel="Suche beenden"
      style={styles.clear}
    >
      <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
    </Pressable>
  );
}

/**
 * The search above the tab bar on iOS 26, as its accessory: scrolling down shrinks the tab
 * bar, and UIKit moves this one in beside it. The keyboard would cover it, so a tap opens
 * `TabSearchField`.
 */
export function TabSearchBar({ tab }: { tab: SearchTab }) {
  const theme = useTheme();
  const query = useTabQuery(tab);
  const isInline = NativeTabs.BottomAccessory.usePlacement() === 'inline';
  const placeholder = TAB_SEARCH[tab];
  return (
    <View style={styles.bar}>
      <Pressable
        onPress={() => useTabSearchStore.setState({ typing: tab })}
        accessibilityRole="search"
        accessibilityLabel={query ? `${placeholder}: ${query}` : placeholder}
        style={styles.open}
      >
        <Ionicons name="search" size={20} color={theme.text} />
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
          style={[styles.text, { color: query ? theme.text : theme.textSecondary }]}
        >
          {query || (isInline ? 'Suchen' : placeholder)}
        </Text>
      </Pressable>
      {query !== '' && <ClearButton tab={tab} />}
    </View>
  );
}

/** The field itself, riding on the keyboard while somebody types. */
export function TabSearchField({ tab }: { tab: SearchTab }) {
  const theme = useTheme();
  const query = useTabQuery(tab);
  const isTyping = useTabSearchStore((s) => s.typing === tab);
  if (!isTyping) return null;
  return (
    <KeyboardStickyView style={styles.sticky}>
      <GlassSurface style={styles.field}>
        <Ionicons name="search" size={20} color={theme.text} />
        <TextInput
          value={query}
          onChangeText={(text) => setTabQuery(tab, text)}
          onBlur={() => useTabSearchStore.setState({ typing: null })}
          placeholder={TAB_SEARCH[tab]}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={TAB_SEARCH[tab]}
          returnKeyType="search"
          autoCorrect={false}
          autoFocus
          maxFontSizeMultiplier={1.3}
          style={[styles.text, { color: theme.text }]}
        />
        <ClearButton tab={tab} />
      </GlassSurface>
    </KeyboardStickyView>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  open: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    paddingHorizontal: spacing.medium,
  },
  text: { flex: 1, fontFamily: BODY_FONT, fontSize: 16 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sticky: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.small },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    height: 48,
    paddingLeft: spacing.medium,
    borderRadius: borderRadius.full,
  },
});
