import { FRIENDS, friendSvgXml } from '@gruenerator/shared/agents';
import { useFriends } from '@gruenerator/shared/hooks';
import { View, Text, StyleSheet } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { colors, chatType, spacing } from '../../theme';
import { type FriendTarget, useOpenFriendChat } from '../friends/useOpenFriendChat';
import { openFriendSettings } from '../settings/openSettings';

import { DRAWER_ICON, DrawerNavRow } from './DrawerNavRow';

import type { Theme } from '../../theme/colors';

/**
 * Soli and Groala as entries of the drawer's menu, as on web: only the friends
 * `GET /api/friends` lists, nothing while there are none.
 */
export function FriendsSection({
  theme,
  onOpen,
}: {
  theme: Theme;
  onOpen: (target: FriendTarget) => void;
}) {
  const friends = useFriends();
  const open = useOpenFriendChat(onOpen);

  const byId = new Map((friends.data ?? []).map((f) => [f.id, f]));
  const listed = FRIENDS.filter((f) => byId.has(f.id));
  if (listed.length === 0) return null;

  const rows = listed.map((friend) => {
    const summary = byId.get(friend.id)!;
    const paused =
      summary.proactive === false
        ? summary.pausedReason === 'failures'
          ? 'gestört'
          : 'still'
        : null;
    return (
      <DrawerNavRow
        key={friend.id}
        theme={theme}
        title={friend.title}
        // Larger than the icon column and centred in it, so the names line up.
        icon={
          <View style={styles.head}>
            <SvgXml xml={friendSvgXml(friend.id)} width={HEAD} height={HEAD} />
          </View>
        }
        accessibilityLabel={[friend.title, paused, summary.unread ? 'neue Nachricht' : null]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint="Lange drücken für die Einstellungen"
        disabled={open.isPending}
        onPress={() => open.mutate(friend.id)}
        onLongPress={() => openFriendSettings(friend.id)}
      >
        {paused && <Text style={[styles.paused, { color: theme.textSecondary }]}>{paused}</Text>}
        {summary.unread && <View style={[styles.dot, { backgroundColor: colors.primary[500] }]} />}
      </DrawerNavRow>
    );
  });
  return (
    <>
      {rows}
      <View style={[styles.divider, { backgroundColor: theme.border }]} />
    </>
  );
}

const HEAD = 30;

const styles = StyleSheet.create({
  head: { marginHorizontal: (DRAWER_ICON - HEAD) / 2 },
  paused: { ...chatType.chatLabel },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.small,
    marginVertical: spacing.medium,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
