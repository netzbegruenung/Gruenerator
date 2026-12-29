import { type MenuAction } from '@expo/ui/community/menu';
import { type RecentItem, type RecentKind } from '@gruenerator/contracts';
import { RECENT_KIND_LABELS } from '@gruenerator/shared/hooks';
import {
  canRenameRecent,
  deleteRecent,
  renameRecent,
  LinkedArticleError,
} from '@gruenerator/shared/media-library';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { memo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { BODY_FONT, borderRadius, chatType, spacing } from '../../theme';
import { RenameSheet } from '../common/RenameSheet';

import { ROW_HEIGHT } from './DrawerNavRow';
import { MenuActionSheet } from './MenuActionSheet';

import type { Theme } from '../../theme/colors';

const KIND_ICONS: Record<RecentKind, IoniconsIconName> = {
  // A chat only wears an icon when a sharepic was made in it.
  chat: 'image-outline',
  doc: 'document-text-outline',
  sharepic: 'image-outline',
  board: 'albums-outline',
  video: 'videocam-outline',
  notebook: 'book-outline',
};

/** The format at a row's right end. The row's label names it, so it is silent itself. */
export function RecentKindIcon({ kind, theme }: { kind: RecentKind; theme: Theme }) {
  return (
    <View style={styles.icon} accessible={false}>
      <Ionicons name={KIND_ICONS[kind]} size={18} color={theme.textSecondary} />
    </View>
  );
}

const RENAME: MenuAction = { id: 'rename', title: 'Umbenennen' };
const DELETE: MenuAction = { id: 'delete', title: 'Löschen', attributes: { destructive: true } };

/** A line of the drawer's „Zuletzt" that is not one of the runtime's chats. Hold it to act on it. */
export const RecentRow = memo(function RecentRow({
  item,
  theme,
  onOpen,
}: {
  item: RecentItem;
  theme: Theme;
  onOpen: (item: RecentItem) => void;
}) {
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const hasMenu = item.isOwner && item.kind !== 'chat';

  const refresh = () => {
    for (const key of ['content', 'studio', 'recent-activity', 'notebook-collections']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const run = async (action: () => Promise<boolean>, failure: string) => {
    // A blog article's document says why it stays; everything else only that it did not work.
    let why = 'Bitte versuche es erneut.';
    const ok = await action().catch((error: unknown) => {
      if (error instanceof LinkedArticleError) why = error.message;
      return false;
    });
    if (ok) refresh();
    else Alert.alert(failure, why);
  };

  const confirmDelete = () =>
    Alert.alert(
      'Löschen?',
      `„${item.title}“ landet im Papierkorb. Dort kannst du es 30 Tage lang wiederherstellen.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () => void run(() => deleteRecent(item), 'Nicht gelöscht'),
        },
      ]
    );

  return (
    <>
      <Pressable
        onPress={() => onOpen(item)}
        onLongPress={hasMenu ? () => setMenuOpen(true) : undefined}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${RECENT_KIND_LABELS[item.kind]}`}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: pressed ? theme.surface : 'transparent' },
        ]}
      >
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {item.title}
        </Text>
        <RecentKindIcon kind={item.kind} theme={theme} />
      </Pressable>
      {hasMenu && (
        <>
          <MenuActionSheet
            visible={menuOpen}
            theme={theme}
            heading={item.title}
            actions={canRenameRecent(item) ? [RENAME, DELETE] : [DELETE]}
            onSelect={(id) => (id === 'rename' ? setRenaming(true) : confirmDelete())}
            onClose={() => setMenuOpen(false)}
          />
          <RenameSheet
            title={renaming ? item.title : null}
            onSave={(title) =>
              void run(() => renameRecent(item, title), 'Umbenennen fehlgeschlagen')
            }
            onClose={() => setRenaming(false)}
          />
        </>
      )}
    </>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingLeft: spacing.small,
    minHeight: ROW_HEIGHT,
    borderRadius: borderRadius.medium,
  },
  title: { ...chatType.chatBody, flex: 1, fontFamily: BODY_FONT },
  // As wide as the filter button above it, so the two stand in one column.
  icon: { width: 44, alignItems: 'center' },
});
