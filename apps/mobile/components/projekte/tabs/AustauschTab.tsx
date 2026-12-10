import { filterGroupFeed, type GroupFeedItem } from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRef, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';

import { type ShareItemActions } from '../../../hooks/useShareItemActions';
import { useTheme } from '../../../hooks/useTheme';
import { colors, spacing, BODY_FONT } from '../../../theme';
import { SkeletonRows } from '../../common';
import { GroupFeedCard } from '../GroupFeedCard';

/**
 * Reiter „Austausch“: Suche, Beitragsliste und der Sprung zu einem Beitrag aus
 * einer Benachrichtigung (`focusShareId`). Die Liste steht direkt im Inhalt der
 * Hülle, deshalb scrollt `scrollRef` (deren ScrollView) zur Karte.
 */
export function AustauschTab({
  groupId,
  token,
  items,
  isPending,
  isError,
  canShare,
  canPost,
  focusShareId,
  scrollRef,
  shareActions,
  onWritePost,
  onOpen,
  onShowComments,
}: {
  groupId: string;
  token: string | null;
  /** Schon um verborgene Mitglieder bereinigt und auf den Austausch eingegrenzt. */
  items: GroupFeedItem[];
  isPending: boolean;
  isError: boolean;
  canShare: boolean;
  canPost: boolean;
  focusShareId: string | null;
  scrollRef: RefObject<KeyboardAwareScrollViewRef | null>;
  shareActions: ShareItemActions;
  onWritePost: () => void;
  onOpen: (item: GroupFeedItem) => void;
  onShowComments: (item: GroupFeedItem) => void;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  // Die Suche öffnet die Lupe im Kopf des Austauschs, kein stehendes Feld.
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = () => {
    setQuery('');
    setSearchOpen(false);
  };
  // Karte und Liste melden ihre Lage getrennt (die Karte zuerst); gescrollt wird einmal, wenn beide da sind.
  const focus = useRef<{ listY: number | null; cardY: number | null; done: boolean }>({
    listY: null,
    cardY: null,
    done: false,
  });
  const scrollToFocus = () => {
    const f = focus.current;
    if (f.done || f.listY === null || f.cardY === null) return;
    f.done = true;
    scrollRef.current?.scrollTo({
      y: Math.max(0, f.listY + f.cardY - spacing.small),
      animated: true,
    });
  };

  const visible = filterGroupFeed(items, query);
  const emptyText = query.trim()
    ? `Kein Beitrag passt zu „${query.trim()}“.`
    : canShare
      ? `Noch nichts im Austausch. Schreib etwas an das Projekt oder teile einen Inhalt mit einer Notiz.`
      : 'Noch keine Beiträge.';

  return (
    <>
      <View style={styles.padded}>
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: theme.text }]} accessibilityRole="header">
            Austausch
          </Text>
          <Pressable
            onPress={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? 'Suche schließen' : 'Im Austausch suchen'}
            style={styles.sectionButton}
          >
            <Ionicons
              name={searchOpen ? 'close' : 'search'}
              size={20}
              color={theme.textSecondary}
            />
          </Pressable>
          {canPost ? (
            <Pressable
              onPress={onWritePost}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Neuer Beitrag"
              style={styles.sectionButton}
            >
              <Ionicons name="add" size={24} color={theme.text} />
            </Pressable>
          ) : null}
        </View>
        {searchOpen ? (
          <View style={[styles.search, { backgroundColor: theme.card }]}>
            <Ionicons name="search" size={18} color={theme.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              autoFocus
              placeholder="Im Austausch suchen"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Im Austausch suchen"
              style={[styles.searchInput, { color: theme.text }]}
              returnKeyType="search"
            />
          </View>
        ) : null}
      </View>

      {isPending ? (
        <View style={styles.padded}>
          <SkeletonRows count={3} leading={44} />
        </View>
      ) : isError ? (
        <Text style={[styles.emptyLine, { color: colors.semantic.error }]}>
          Inhalte konnten nicht geladen werden.
        </Text>
      ) : visible.length === 0 ? (
        <Text style={[styles.emptyLine, { color: theme.textSecondary }]}>{emptyText}</Text>
      ) : (
        <View
          style={styles.padded}
          onLayout={(e) => {
            focus.current.listY = e.nativeEvent.layout.y;
            scrollToFocus();
          }}
        >
          {visible.map((item) => (
            <View
              key={item.key}
              onLayout={(e) => {
                if (!focusShareId || item.share?.shareId !== focusShareId) return;
                focus.current.cardY = e.nativeEvent.layout.y;
                scrollToFocus();
              }}
            >
              <GroupFeedCard
                item={item}
                groupId={groupId}
                token={token}
                canComment
                shareActions={shareActions}
                onOpen={onOpen}
                onShowComments={onShowComments}
              />
            </View>
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  padded: { paddingHorizontal: spacing.medium, gap: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsmall },
  sectionTitle: { flex: 1, fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  sectionButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  search: {
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  searchInput: { flex: 1, fontFamily: BODY_FONT, fontSize: 15, height: 44 },
  emptyLine: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    textAlign: 'center',
    paddingHorizontal: spacing.large,
    paddingTop: spacing.large,
  },
});
