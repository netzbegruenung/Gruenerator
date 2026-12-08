import { type FriendId, type FriendSummary } from '@gruenerator/contracts';
import { FRIENDS } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, View, Text, Pressable, StyleSheet } from 'react-native';

import { colors, spacing, borderRadius, BODY_FONT, chatType } from '../../theme';

import type { Theme } from '../../theme/colors';

const FRIENDS_KEY = ['friends'] as const;

/** Where a Friend opens: the thread's row id and the agent that answers in it. */
export interface FriendTarget {
  threadId: string;
  agentId: string;
}

/**
 * The server decides access (FRIENDS_ADMIN_ONLY answers 404), not the app: a
 * client-side admin check would keep shipped binaries blind once Friends opens
 * up. "No access" is cached as `null` data, so the drawer doesn't re-ask on
 * every mount.
 */
function useFriends() {
  return useQuery({
    queryKey: FRIENDS_KEY,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async (): Promise<FriendSummary[] | null> => {
      const res = await getContractsClient().friends.list();
      if (res.status === 404 || res.status === 403) return null;
      if (res.status !== 200) throw new Error('friends list failed');
      return res.body.friends;
    },
  });
}

/**
 * „Friends“ above the chats, as on web. Renders nothing unless `GET /api/friends`
 * succeeds — the endpoint answers non-admins with 404 while `FRIENDS_ADMIN_ONLY` holds.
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
      void queryClient.invalidateQueries({ queryKey: FRIENDS_KEY });
      const friend = FRIENDS.find((f) => f.id === friendId);
      if (friend) onOpen({ threadId: thread.threadId, agentId: friend.agentId });
    },
    onError: () => {
      Alert.alert('Friend konnte nicht geöffnet werden', 'Bitte versuch es gleich noch einmal.');
    },
  });

  if (!friends.data) return null;

  const byId = new Map(friends.data.map((f) => [f.id, f]));

  return (
    <View accessibilityLabel="Friends" style={styles.section}>
      <Text style={[styles.heading, { color: theme.textSecondary }]}>Friends</Text>
      {FRIENDS.map((friend) => {
        const unread = byId.get(friend.id)?.unread ?? false;
        return (
          <Pressable
            key={friend.id}
            onPress={() => open.mutate(friend.id)}
            disabled={open.isPending}
            accessibilityRole="button"
            accessibilityLabel={unread ? `${friend.title}, neue Nachricht` : friend.title}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: pressed ? theme.surface : 'transparent' },
            ]}
          >
            <Ionicons name="megaphone-outline" size={20} color={theme.text} />
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              {friend.title}
            </Text>
            {unread && <View style={[styles.dot, { backgroundColor: colors.primary[500] }]} />}
          </Pressable>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.small,
    minHeight: 52,
    borderRadius: borderRadius.medium,
  },
  title: { ...chatType.chatBody, flex: 1, fontFamily: BODY_FONT },
  dot: { width: 8, height: 8, borderRadius: 4 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.small,
    marginTop: spacing.small,
  },
});
