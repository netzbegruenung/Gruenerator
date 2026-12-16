import { isWorkplaceSectionId, type WorkplaceSectionId } from '@gruenerator/contracts';
import { WORKPLACE_MANIFEST_QUERY_KEY } from '@gruenerator/shared/media-library';
import { useDebouncedSearch } from '@gruenerator/shared/studio-assets';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useScrollToTop } from 'expo-router';
import { Fragment, useCallback, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, type ScrollViewInstance } from 'react-native';

import { MEDIATHEK_QUERY_KEY } from '../../hooks/useMediathek';
import { colors, spacing } from '../../theme';
import { GRID_MAX_WIDTH } from '../../theme/layout';
import { useNeutralPageColor } from '../common/NeutralBackdrop';
import { PageSearchField, SearchFab } from '../common/SearchFab';
import { ScreenScaffold } from '../navigation/ScreenScaffold';
import { useShareToken } from '../studio-assets/useShareToken';

import { FormatStrip } from './FormatStrip';
import { LibrarySection } from './LibrarySection';
import { useAppWorkplace } from './studioFormatsApp';
import { PopularVorlagenRow, VorlagenCategories } from './VorlagenShelves';

/**
 * Web's `/workplace` on the phone, the Workplace tab (route `/studio`, kept for
 * links and favourites): start a design or document by format, „Deine
 * Inhalte" with its filters, then the Vorlagen, in the order `GET /api/workplace`
 * sends. A section the app does not have (yet) is skipped. While searching only
 * the own content shows, as on web. The search is a round button bottom right
 * that opens its field where the Start tab's composer sits.
 */
export function WorkplaceScreen() {
  const queryClient = useQueryClient();
  const token = useShareToken();
  const [searchInput, setSearchInput] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const search = useDebouncedSearch(searchInput);
  const workplace = useAppWorkplace();
  // A second tap on the tab scrolls back to the top (Android; iOS does it natively).
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  const pageColor = useNeutralPageColor('green');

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

  const renderSection = (id: WorkplaceSectionId): ReactNode => {
    switch (id) {
      case 'formats':
        return search ? null : <FormatStrip tiles={workplace.tiles} />;
      case 'library':
        return <LibrarySection search={search} />;
      case 'vorlagen-categories':
        return search ? null : <VorlagenCategories token={token} />;
      case 'vorlagen-popular':
        return search ? null : <PopularVorlagenRow token={token} />;
      // Web only so far.
      case 'collections':
      case 'vorlagen-canva':
        return null;
    }
  };

  const refresh = () => {
    setRefreshing(true);
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['content'] }),
      queryClient.invalidateQueries({ queryKey: ['vorlagen-popular'] }),
      queryClient.invalidateQueries({ queryKey: WORKPLACE_MANIFEST_QUERY_KEY }),
    ]).finally(() => setRefreshing(false));
  };

  return (
    <ScreenScaffold title="Workplace" pageColor={pageColor}>
      <ScrollView
        ref={scrollRef}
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
        <PageSearchField
          value={searchInput}
          placeholder="Workplace durchsuchen …"
          onChange={setSearchInput}
          style={styles.search}
        />
        {workplace.sections.filter(isWorkplaceSectionId).map((id) => (
          <Fragment key={id}>{renderSection(id)}</Fragment>
        ))}
      </ScrollView>
      <SearchFab
        surface="studio"
        placeholder="Workplace durchsuchen …"
        accessibilityLabel="Workplace durchsuchen"
        onChange={setSearchInput}
      />
    </ScreenScaffold>
  );
}

const styles = StyleSheet.create({
  // The sections carry their own side padding; the field needs it here.
  search: { paddingHorizontal: spacing.medium },
  content: {
    width: '100%',
    maxWidth: GRID_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.small,
    paddingBottom: spacing.xxlarge,
    gap: spacing.large,
  },
});
