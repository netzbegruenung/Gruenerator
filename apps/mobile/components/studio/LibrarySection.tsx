import { type EditableMediathekItem, LinkedArticleError } from '@gruenerator/shared/media-library';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import {
  mediathekEntryKey,
  officeItemOf,
  toLibraryCard,
  videoProjectSlug,
} from '../../hooks/mediathekItems';
import { MEDIATHEK_QUERY_KEY, type RenamableItem, useMediathek } from '../../hooks/useMediathek';
import { type RecentItem } from '../../hooks/useRecentActivity';
import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, typography } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';
import { ListRow } from '../common/ListRow';
import { RecentItemsSection, useRecentCardColumns } from '../common/RecentItemsSection';
import { RenameSheet } from '../common/RenameSheet';
import { pushOfficeItem } from '../office/officeItem';

/** In the Workplace two rows, as on web; the heading opens the page with all of them. */
const COLLAPSED_ROWS = 2;

type Canvas = Extract<EditableMediathekItem, { kind: 'canvas' }>;

/**
 * „Deine Inhalte": everything in the person's Workplace — designs, documents,
 * sheets, decks, boards, Sharepics, KI-Bilder, Reels, Video-Editor projects,
 * uploads. Without web's filters: on the phone the search finds it. A design's
 * ⋮ duplicates, renames or deletes it, an office entry renames or deletes it,
 * everything else can be deleted; all of it moves to the Papierkorb.
 *
 * `isPage` is the page of its own (`/(focused)/inhalte`). There and while searching
 * everything shows, and the scroll view loads the rest (`useLoadOnScroll`).
 */
export function LibrarySection({ search, isPage }: { search: string; isPage?: boolean }) {
  const queryClient = useQueryClient();
  const theme = useTheme();
  const router = useRouter();
  const library = useMediathek(search);
  const [active, setActive] = useState<EditableMediathekItem | null>(null);
  const [renaming, setRenaming] = useState<RenamableItem | null>(null);
  // The action that waits for the menu to leave: a second sheet cannot rise
  // while the first is still sliding out (see `BottomSheet.onDismissed`).
  const afterClose = useRef<(() => void) | null>(null);

  const byKey = useMemo(
    () => new Map(library.items.map((item) => [mediathekEntryKey(item), item])),
    [library.items]
  );
  const cards = useMemo(() => library.items.map(toLibraryCard), [library.items]);
  const columns = useRecentCardColumns();
  const showsAll = isPage || search !== '';
  const shown = showsAll ? cards : cards.slice(0, columns * COLLAPSED_ROWS);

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

  const open = (item: EditableMediathekItem) => {
    switch (item.kind) {
      case 'office':
        pushOfficeItem(router, officeItemOf(item));
        return;
      case 'media':
        router.push({
          pathname: '/(fullscreen)/pushed-content',
          params: {
            shareToken: item.shareToken,
            mediaType: item.mediaType,
            title: item.title ?? '',
          },
        });
        return;
      case 'canvas':
        router.push({
          pathname: '/(fullscreen)/canvas-viewer',
          params: { id: item.id, title: item.title || 'Design' },
        });
        return;
      case 'video':
        router.push({ pathname: '/(fullscreen)/subtitle-editor', params: { projectId: item.id } });
        return;
      case 'videoProject': {
        const slug = videoProjectSlug(item.href);
        if (!slug) return;
        router.push({
          pathname: '/(fullscreen)/web-viewer',
          params: { path: `/studio/videoeditor/${slug}`, title: item.title || 'Video-Editor' },
        });
        return;
      }
    }
  };

  const openCard = (card: RecentItem) => {
    const item = byKey.get(card.id);
    if (item) open(item);
  };

  const closeMenu = (then?: () => void) => {
    afterClose.current = then ?? null;
    setActive(null);
  };

  const confirmDelete = (item: EditableMediathekItem) => {
    const title = item.kind === 'media' ? (item.title ?? 'Ohne Titel') : item.title;
    Alert.alert(
      'Löschen?',
      `„${title}“ landet im Papierkorb. Dort kannst du es 30 Tage lang wiederherstellen.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () =>
            void library.remove(item).then(
              (ok) => {
                if (!ok) Alert.alert('Nicht gelöscht', 'Bitte versuche es erneut.');
              },
              (error: unknown) =>
                Alert.alert(
                  'Nicht gelöscht',
                  error instanceof LinkedArticleError ? error.message : 'Bitte versuche es erneut.'
                )
            ),
        },
      ]
    );
  };

  const duplicate = (item: Canvas) =>
    void library.duplicate(item).then(
      (ok) => {
        if (!ok) Alert.alert('Duplizieren fehlgeschlagen', 'Bitte versuche es erneut.');
      },
      () => Alert.alert('Duplizieren fehlgeschlagen', 'Bitte versuche es erneut.')
    );

  const saveRename = (title: string) => {
    const item = renaming;
    setRenaming(null);
    if (!item) return;
    void library.rename(item, title).then(
      (ok) => {
        if (!ok) Alert.alert('Umbenennen fehlgeschlagen', 'Bitte versuche es erneut.');
      },
      () => Alert.alert('Umbenennen fehlgeschlagen', 'Bitte versuche es erneut.')
    );
  };

  const settled = !library.isLoading;

  return (
    <View style={styles.section}>
      <View style={styles.grid}>
        <RecentItemsSection
          title={isPage ? null : 'Deine Inhalte'}
          onShowAll={
            cards.length > shown.length ? () => router.push('/(focused)/inhalte') : undefined
          }
          items={shown}
          isLoading={library.isLoading}
          accent={colors.primary[600]}
          onOpen={openCard}
          onActions={(card) => setActive(byKey.get(card.id) ?? null)}
        />

        {settled && library.isError && cards.length === 0 ? (
          <Text style={[styles.hint, { color: theme.textSecondary }]}>
            Deine Inhalte konnten nicht geladen werden. Zieh die Seite nach unten, um es erneut zu
            versuchen.
          </Text>
        ) : settled && cards.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {search ? 'Nichts gefunden' : 'Noch keine Inhalte'}
            </Text>
            <Text style={[styles.hint, { color: theme.textSecondary }]}>
              {search
                ? 'Versuche einen anderen Suchbegriff.'
                : 'Was du im Chat an Sharepics, KI-Bildern und Dokumenten erstellst, landet automatisch hier, ebenso Reels, Designs und Boards.'}
            </Text>
          </View>
        ) : null}

        {library.isFetchingNextPage && <ActivityIndicator color={colors.primary[600]} />}
      </View>

      <BottomSheet
        visible={active !== null}
        onClose={() => closeMenu()}
        onDismissed={() => {
          const next = afterClose.current;
          afterClose.current = null;
          next?.();
        }}
        padded
      >
        {active ? (
          <View>
            <ListRow
              icon="open-outline"
              title="Öffnen"
              onPress={() => closeMenu(() => open(active))}
            />
            {active.kind === 'canvas' ? (
              <ListRow
                icon="copy-outline"
                title="Duplizieren"
                onPress={() => closeMenu(() => duplicate(active))}
              />
            ) : null}
            {active.kind === 'canvas' || active.kind === 'office' ? (
              <ListRow
                icon="create-outline"
                title="Umbenennen"
                onPress={() => closeMenu(() => setRenaming(active))}
              />
            ) : null}
            <ListRow
              icon="trash-outline"
              title="Löschen"
              destructive
              last
              onPress={() => closeMenu(() => confirmDelete(active))}
            />
          </View>
        ) : null}
      </BottomSheet>

      <RenameSheet
        title={renaming ? renaming.title : null}
        onSave={saveRename}
        onClose={() => setRenaming(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.small,
  },
  grid: {
    paddingHorizontal: spacing.medium,
    gap: spacing.small,
  },
  empty: {
    gap: spacing.xxsmall,
    paddingVertical: spacing.medium,
    alignItems: 'center',
  },
  emptyTitle: {
    ...typography.bodyBold,
  },
  hint: {
    ...typography.bodySmall,
    textAlign: 'center',
  },
});
