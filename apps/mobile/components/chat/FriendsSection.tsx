import { type FriendId } from '@gruenerator/contracts';
import { FRIENDS, friendSvgXml } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY, useFriends } from '@gruenerator/shared/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, View, Text, StyleSheet } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { colors, chatType } from '../../theme';
import { openFriendSettings } from '../settings/openSettings';

import { DRAWER_ICON, DrawerNavRow } from './DrawerNavRow';

import type { Theme } from '../../theme/colors';

/** Where a Friend opens: the thread's row id and the agent that answers in it. */
export interface FriendTarget {
  threadId: string;
  agentId: string;
}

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
  const queryClient = useQueryClient();

  const open = useMutation({
    mutationFn: async (friendId: FriendId) => {
      const res = await getContractsClient().friends.thread({ params: { friendId } });
      if (res.status !== 200) throw new Error('friend thread failed');
      return res.body;
    },
    onSuccess: (thread, friendId) => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
      const friend = FRIENDS.find((f) => f.id === friendId);
      if (friend) onOpen({ threadId: thread.threadId, agentId: friend.agentId });
    },
    onError: () => {
      Alert.alert('Friend konnte nicht geöffnet werden', 'Bitte versuch es gleich noch einmal.');
    },
  });

  const byId = new Map((friends.data ?? []).map((f) => [f.id, f]));
  const listed = FRIENDS.filter((f) => byId.has(f.id));
  if (listed.length === 0) return null;

  return listed.map((friend) => {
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
}

const HEAD = 30;

const styles = StyleSheet.create({
  head: { marginHorizontal: (DRAWER_ICON - HEAD) / 2 },
  paused: { ...chatType.chatLabel },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
