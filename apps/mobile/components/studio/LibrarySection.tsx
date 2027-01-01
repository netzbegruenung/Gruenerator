import { type CanvasFormatId, type MediathekFilter } from '@gruenerator/contracts';
import { type EditableMediathekItem, LinkedArticleError } from '@gruenerator/shared/media-library';
import { DESIGN_FORMAT_OPTIONS, STUDIO_LIBRARY_FILTERS } from '@gruenerator/shared/studio';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  mediathekEntryKey,
  officeItemOf,
  toLibraryCard,
  videoProjectSlug,
} from '../../hooks/mediathekItems';
import { type RenamableItem, useMediathek } from '../../hooks/useMediathek';
import { type RecentItem } from '../../hooks/useRecentActivity';
import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, typography } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';
import { Button } from '../common/Button';
import { ChipGroup, type ChipOption } from '../common/ChipGroup';
import { ListRow } from '../common/ListRow';
import { RecentItemsSection, useRecentCardColumns } from '../common/RecentItemsSection';
import { RenameSheet } from '../common/RenameSheet';
import { pushOfficeItem } from '../office/officeItem';

const ALL_FORMATS = 'all';
/** „Deine Inhalte" opens on two rows, as on web; „Mehr anzeigen" shows the rest. */
const COLLAPSED_ROWS = 2;
const FORMAT_CHIPS: ChipOption[] = [
  { id: ALL_FORMATS, label: 'Alle Formate' },
  ...DESIGN_FORMAT_OPTIONS.map((option) => ({ id: option.format, label: option.label })),
];

type Canvas = Extract<EditableMediathekItem, { kind: 'canvas' }>;

/**
 * „Deine Inhalte": everything in the person's Workplace — designs, documents,
 * sheets, decks, boards, Sharepics, KI-Bilder, Reels, Video-Editor projects,
 * uploads — with web's type filter and, for designs, the format filter. A
 * design's ⋮ duplicates, renames or deletes it, an office entry renames or
 * deletes it, everything else can be deleted; all of it moves to the Papierkorb.
 */
export function LibrarySection({ search }: { search: string }) {
  const theme = useTheme();
  const router = useRouter();
  const [typ, setTyp] = useState<MediathekFilter>('all');
  const [format, setFormat] = useState<CanvasFormatId | null>(null);
  const library = useMediathek({ typ, search, format: typ === 'design' ? format : null });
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
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? cards : cards.slice(0, columns * COLLAPSED_ROWS);
  const canExpand = !expanded && (cards.length > shown.length || library.hasMore);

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

  const filtered = typ !== 'all' || search !== '';
  const settled = !library.isLoading;

  return (
    <View style={styles.section}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        <ChipGroup<MediathekFilter>
          options={STUDIO_LIBRARY_FILTERS}
          selected={typ}
          onSelect={(value) => {
            if (typeof value === 'string') setTyp(value);
          }}
        />
      </ScrollView>
      {typ === 'design' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          <ChipGroup<string>
            options={FORMAT_CHIPS}
            selected={format ?? ALL_FORMATS}
            onSelect={(value) => {
              if (typeof value !== 'string') return;
              const option = DESIGN_FORMAT_OPTIONS.find((o) => o.format === value);
              setFormat(option ? option.format : null);
            }}
          />
        </ScrollView>
      ) : null}

      <View style={styles.grid}>
        <RecentItemsSection
          title="Deine Inhalte"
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
              {filtered ? 'Nichts gefunden' : 'Noch keine Inhalte'}
            </Text>
            <Text style={[styles.hint, { color: theme.textSecondary }]}>
              {filtered
                ? 'Versuche einen anderen Suchbegriff oder Filter.'
                : 'Was du im Chat an Sharepics, KI-Bildern und Dokumenten erstellst, landet automatisch hier, ebenso Reels, Designs und Boards.'}
            </Text>
          </View>
        ) : null}

        {canExpand ? (
          <Button variant="outline" onPress={() => setExpanded(true)} style={styles.more}>
            Mehr anzeigen
          </Button>
        ) : library.hasMore ? (
          <Button
            variant="outline"
            onPress={library.loadMore}
            loading={library.isFetchingNextPage}
            style={styles.more}
          >
            Mehr laden
          </Button>
        ) : null}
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
  chips: {
    paddingHorizontal: spacing.medium,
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
  more: {
    alignSelf: 'center',
  },
});
