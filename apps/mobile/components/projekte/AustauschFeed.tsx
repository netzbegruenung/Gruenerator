import { filterGroupFeed, type GroupFeedItem } from '@gruenerator/shared/groups';
import { useRef, type RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';

import { type ShareItemActions } from '../../hooks/useShareItemActions';
import { useTheme } from '../../hooks/useTheme';
import { spacing, BODY_FONT } from '../../theme';

import { GroupFeedCard } from './GroupFeedCard';

/**
 * Der Austausch: die Beiträge des Projekts und der Sprung zu einem aus einer
 * Benachrichtigung (`focusShareId`). Die Liste steht direkt im Inhalt der
 * Seite, deshalb scrollt `scrollRef` (deren ScrollView) zur Karte.
 */
export function AustauschFeed({
  groupId,
  token,
  items,
  query,
  canShare,
  focusShareId,
  scrollRef,
  shareActions,
  onOpen,
  onShowComments,
}: {
  groupId: string;
  token: string | null;
  /** Schon um verborgene Mitglieder bereinigt und auf den Austausch eingegrenzt. */
  items: GroupFeedItem[];
  query: string;
  canShare: boolean;
  focusShareId: string | null;
  scrollRef: RefObject<KeyboardAwareScrollViewRef | null>;
  shareActions: ShareItemActions;
  onOpen: (item: GroupFeedItem) => void;
  onShowComments: (item: GroupFeedItem) => void;
}) {
  const theme = useTheme();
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

  if (visible.length === 0) {
    return <Text style={[styles.empty, { color: theme.textSecondary }]}>{emptyText}</Text>;
  }
  return (
    <View
      style={styles.list}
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
  );
}

const styles = StyleSheet.create({
  list: { gap: 14 },
  empty: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    textAlign: 'center',
    paddingHorizontal: spacing.large,
    paddingTop: spacing.large,
  },
});
