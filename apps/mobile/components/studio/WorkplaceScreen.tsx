import { useDebouncedSearch } from '@gruenerator/shared/studio-assets';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text } from 'react-native';

import { MEDIATHEK_QUERY_KEY } from '../../hooks/useMediathek';
import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, typography } from '../../theme';
import { GRID_MAX_WIDTH } from '../../theme/layout';
import { BottomComposerBar } from '../common/BottomComposerBar';
import { ScreenScaffold } from '../navigation/ScreenScaffold';
import { useShareToken } from '../studio-assets/useShareToken';

import { FormatStrip } from './FormatStrip';
import { LibrarySection } from './LibrarySection';
import { PopularVorlagenRow, VorlagenCategories } from './VorlagenShelves';

/**
 * Web's `/workplace` on the phone, the Workplace tab (route `/studio`, kept for
 * links and favourites): the centred question, then start a design or
 * document by format, „Deine Inhalte" with its filters, then the Vorlagen.
 * While searching only the own content shows, as on web. The search sits where
 * the Start tab's composer sits, docked above the tab bar, so every tab has its
 * field in the same place.
 */
export function WorkplaceScreen() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const token = useShareToken();
  const [searchInput, setSearchInput] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const search = useDebouncedSearch(searchInput);

  // A design made in the web viewer (format strip, a Vorlage) or edited there is
  // new or changed when the person comes back; web's list refreshes on its own
  // because it never leaves the page. The first focus is the mount, which loads anyway.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) {
        void queryClient.invalidateQueries({ queryKey: MEDIATHEK_QUERY_KEY });
      }
      focusedBefore.current = true;
    }, [queryClient])
  );

  const refresh = () => {
    setRefreshing(true);
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['content'] }),
      queryClient.invalidateQueries({ queryKey: ['vorlagen-popular'] }),
    ]).finally(() => setRefreshing(false));
  };

  return (
    <ScreenScaffold title="Workplace">
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary[600]}
          />
        }
      >
        <Text style={[styles.heading, { color: theme.text }]} accessibilityRole="header">
          Woran arbeitest du heute?
        </Text>

        {search ? null : <FormatStrip />}
        <LibrarySection search={search} />
        {search ? null : (
          <>
            <VorlagenCategories token={token} />
            <PopularVorlagenRow token={token} />
          </>
        )}
      </ScrollView>
      <BottomComposerBar
        placeholder="Workplace durchsuchen …"
        submitAs="search"
        onTextChange={setSearchInput}
        onSend={() => false}
      />
    </ScreenScaffold>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: GRID_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.small,
    paddingBottom: spacing.xxlarge,
    gap: spacing.large,
  },
  heading: { ...typography.h3, textAlign: 'center', paddingHorizontal: spacing.medium },
});
