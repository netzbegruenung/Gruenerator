import { type FriendId } from '@gruenerator/contracts';
import { FRIENDS, friendSvgXml } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY, useFriends } from '@gruenerator/shared/hooks';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, View, Text, Pressable, StyleSheet } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { colors, spacing, borderRadius, BODY_FONT, chatType } from '../../theme';
import { openFriendSettings } from '../settings/openSettings';

import type { Theme } from '../../theme/colors';

/** Where a Friend opens: the thread's row id and the agent that answers in it. */
export interface FriendTarget {
  threadId: string;
  agentId: string;
}

/**
 * „Friends“ above the chats, as on web: only the friends `GET /api/friends`
 * lists, nothing while there are none.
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

  return (
    <View accessibilityLabel="Friends" style={styles.section}>
      <Text style={[styles.heading, { color: theme.textSecondary }]}>Friends</Text>
      {listed.map((friend) => {
        const summary = byId.get(friend.id)!;
        const unread = summary.unread;
        const paused =
          summary.proactive === false
            ? summary.pausedReason === 'failures'
              ? 'gestört'
              : 'still'
            : null;
        const label = [friend.title, friend.subtitle, paused, unread ? 'neue Nachricht' : null]
          .filter(Boolean)
          .join(', ');
        return (
          <View key={friend.id} style={styles.rowWrap}>
            <Pressable
              onPress={() => open.mutate(friend.id)}
              disabled={open.isPending}
              accessibilityRole="button"
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? theme.surface : 'transparent' },
              ]}
            >
              <SvgXml xml={friendSvgXml(friend.id)} width={36} height={36} />
              <View style={styles.names}>
                <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                  {friend.title}
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
                  {friend.subtitle}
                </Text>
              </View>
              {paused && (
                <Text style={[styles.paused, { color: theme.textSecondary }]}>{paused}</Text>
              )}
              {unread && <View style={[styles.dot, { backgroundColor: colors.primary[500] }]} />}
            </Pressable>
            <Pressable
              onPress={() => openFriendSettings(friend.id)}
              accessibilityRole="button"
              accessibilityLabel={`Einstellungen von ${friend.title}`}
              hitSlop={4}
              style={styles.settings}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>
        );
      })}
      <View style={[styles.divider, { backgroundColor: theme.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing.xsmall },
  heading: {
    ...chatType.chatLabel,
    fontWeight: '700',
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.xsmall,
  },
  rowWrap: { flexDirection: 'row', alignItems: 'center' },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.small,
    minHeight: 52,
    borderRadius: borderRadius.medium,
  },
  paused: { ...chatType.chatLabel },
  settings: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  names: { flex: 1 },
  title: { ...chatType.chatBody, fontFamily: BODY_FONT },
  subtitle: { ...chatType.chatLabel },
  dot: { width: 8, height: 8, borderRadius: 4 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.small,
    marginTop: spacing.small,
  },
});
