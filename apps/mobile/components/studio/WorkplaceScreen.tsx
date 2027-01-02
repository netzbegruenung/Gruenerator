import { isWorkplaceSectionId, type WorkplaceSectionId } from '@gruenerator/contracts';
import { CANVA_VORLAGEN_QUERY_KEY } from '@gruenerator/shared/marketplace';
import { WORKPLACE_MANIFEST_QUERY_KEY } from '@gruenerator/shared/media-library';
import { type StudioFormatId } from '@gruenerator/shared/studio';
import { useDebouncedSearch } from '@gruenerator/shared/studio-assets';
import { useQueryClient } from '@tanstack/react-query';
import { useScrollToTop } from 'expo-router';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  type ScrollViewInstance,
} from 'react-native';
import { type SFSymbol } from 'sf-symbols-typescript';

import { useLoadOnScroll } from '../../hooks/useMediathek';
import { useTabQuery } from '../../stores/tabSearchStore';
import { colors, spacing } from '../../theme';
import { GRID_MAX_WIDTH } from '../../theme/layout';
import { useNeutralPageColor } from '../common/NeutralBackdrop';
import { TabScreen } from '../navigation/TabScreen';
import { useShareToken } from '../studio-assets/useShareToken';

import { FormatStrip } from './FormatStrip';
import { LibrarySection } from './LibrarySection';
import { useAppWorkplace, useOpenStudioFormat } from './studioFormatsApp';
import { CanvaVorlagenRow, PopularVorlagenRow, VorlagenCategories } from './VorlagenShelves';

/** What the plus can start empty, with its symbol. */
const NEW_ICONS: Partial<Record<StudioFormatId, SFSymbol>> = {
  dokument: 'doc.badge.plus',
  tabelle: 'tablecells',
  board: 'rectangle.split.3x1',
  whiteboard: 'scribble.variable',
  praesentation: 'rectangle.on.rectangle',
  sharepic: 'photo',
  quadrat: 'square',
  story: 'rectangle.portrait',
};

/**
 * Web's `/workplace` on the phone, the Workplace tab (route `/studio`, kept for
 * links and favourites): start a design or document by format, „Deine
 * Inhalte", then the Vorlagen, in the order `GET /api/workplace`
 * sends. A section the app does not have (yet) is skipped. While searching only
 * the own content shows, as on web. The plus starts something empty; the
 * strip has the tools as well.
 */
export function WorkplaceScreen() {
  const queryClient = useQueryClient();
  const token = useShareToken();
  const searchInput = useTabQuery('studio');
  const openTile = useOpenStudioFormat();
  const [refreshing, setRefreshing] = useState(false);
  const search = useDebouncedSearch(searchInput);
  const workplace = useAppWorkplace();
  const loadOnScroll = useLoadOnScroll(search);
  // A second tap on the tab scrolls back to the top (Android; iOS does it natively).
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  const pageColor = useNeutralPageColor('green');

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
      case 'vorlagen-canva':
        return search ? null : <CanvaVorlagenRow />;
      // Web only so far.
      case 'collections':
        return null;
    }
  };

  const refresh = () => {
    setRefreshing(true);
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['content'] }),
      queryClient.invalidateQueries({ queryKey: ['vorlagen-popular'] }),
      queryClient.invalidateQueries({ queryKey: CANVA_VORLAGEN_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: WORKPLACE_MANIFEST_QUERY_KEY }),
    ]).finally(() => setRefreshing(false));
  };

  return (
    <TabScreen
      title="Workplace"
      pageColor={pageColor}
      search="studio"
      actions={workplace.tiles.flatMap((entry) => {
        const icon = entry.format && NEW_ICONS[entry.format.id];
        return icon ? [{ label: entry.tile.title, icon, run: () => openTile(entry) }] : [];
      })}
    >
      <ScrollView
        ref={Platform.OS === 'ios' ? undefined : scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScroll={search ? loadOnScroll : undefined}
        scrollEventThrottle={100}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary[600]}
          />
        }
      >
        {workplace.sections.filter(isWorkplaceSectionId).map((id) => (
          <Fragment key={id}>{renderSection(id)}</Fragment>
        ))}
      </ScrollView>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: GRID_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.small,
    // Clear of Android's floating button.
    paddingBottom: 96,
    gap: spacing.large,
  },
});
