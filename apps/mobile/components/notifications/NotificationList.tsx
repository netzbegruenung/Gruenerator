import {
  useDismissAllNotifications,
  useDismissNotification,
  useMarkNotificationRead,
  useNotificationList,
} from '@gruenerator/shared/notifications';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  useColorScheme,
} from 'react-native';

import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import { colors, spacing, lightTheme, darkTheme, BODY_FONT } from '../../theme';
import { actionUrlToRoute } from '../../utils/actionUrl';

import type { NotificationDto } from '@gruenerator/contracts';

const TYPE_ICONS: Record<string, IoniconsIconName> = {
  document_shared: 'document-text-outline',
  document_permission_changed: 'shield-outline',
  document_access_revoked: 'lock-closed-outline',
  board_updates: 'grid-outline',
  group_member_joined: 'person-add-outline',
  group_member_left: 'person-remove-outline',
  group_role_changed: 'swap-horizontal-outline',
  group_content_shared: 'share-outline',
  group_comment_added: 'chatbubble-outline',
  group_chat_message: 'chatbubbles-outline',
  group_post_created: 'newspaper-outline',
  group_user_mentioned: 'at-outline',
  group_mention_all: 'megaphone-outline',
  group_deleted: 'trash-outline',
  group_join_requested: 'person-add-outline',
  group_join_approved: 'checkmark-circle-outline',
  group_join_denied: 'close-circle-outline',
  group_content_reported: 'flag-outline',
  pushed_content: 'phone-portrait-outline',
};

function formatTimeAgo(dateString: string): string {
  const diff = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'jetzt';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(dateString).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

interface Props {
  /** Called before navigating away (e.g. to close the containing dropdown). */
  onNavigate?: () => void;
}

export function NotificationList({ onNavigate }: Props) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = isDark ? darkTheme : lightTheme;
  const router = useRouter();

  // Always fresh on opening: the badge that brought the person here may be newer
  // than the cached list.
  const {
    data: notifications = [],
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useNotificationList({ scope: 'all', staleTime: 0 });
  const { refreshing, onRefresh } = usePullToRefresh(refetch);
  const { mutate: markAsRead } = useMarkNotificationRead();
  const { mutate: dismiss } = useDismissNotification();
  const { mutate: dismissAll } = useDismissAllNotifications();

  const handlePress = useCallback(
    (notification: NotificationDto) => {
      if (!notification.is_read) markAsRead(notification.id);
      if (notification.action_url) {
        onNavigate?.();
        try {
          router.push(actionUrlToRoute(notification.action_url) as never);
        } catch {
          /* navigation may fail */
        }
      }
    },
    [markAsRead, router, onNavigate]
  );

  const renderItem = useCallback(
    ({ item }: { item: NotificationDto }) => {
      const icon = TYPE_ICONS[item.type] || 'notifications-outline';
      return (
        <Pressable
          style={({ pressed }) => [
            styles.item,
            {
              backgroundColor: item.is_read
                ? pressed
                  ? theme.surface
                  : 'transparent'
                : isDark
                  ? colors.primary[900] + '30'
                  : colors.primary[50],
              borderBottomColor: theme.border,
            },
          ]}
          onPress={() => handlePress(item)}
          accessibilityRole="button"
        >
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: isDark ? colors.grey[800] : colors.grey[100] },
            ]}
          >
            <Ionicons name={icon} size={16} color={colors.primary[600]} />
          </View>
          <View style={styles.itemContent}>
            <Text style={[styles.itemTitle, { color: theme.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            {item.body && (
              <Text style={[styles.itemBody, { color: theme.textSecondary }]} numberOfLines={2}>
                {item.body}
              </Text>
            )}
            <Text style={[styles.itemTime, { color: theme.textSecondary }]}>
              {formatTimeAgo(item.created_at)}
            </Text>
          </View>
          <Pressable
            onPress={() => dismiss(item.id)}
            style={({ pressed }) => [styles.dismissBtn, pressed && { opacity: 0.5 }]}
            accessibilityLabel="Benachrichtigung schließen"
            accessibilityRole="button"
          >
            <Ionicons name="close" size={15} color={theme.textSecondary} />
          </Pressable>
        </Pressable>
      );
    },
    [isDark, theme, handlePress, dismiss]
  );

  // Nothing to report means nothing to show. A heading over the words "Keine
  // Benachrichtigungen" is two lines spent saying there is no news, in a menu
  // whose job is to be short. The separator belongs to this block, so dropping
  // out takes it along instead of leaving a double rule behind.
  if (notifications.length === 0) return null;

  return (
    <View style={styles.container}>
      <View style={[styles.separator, { backgroundColor: theme.border }]} />
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
          Benachrichtigungen
        </Text>
        <Pressable
          onPress={() => dismissAll()}
          style={({ pressed }) => [styles.readAllBtn, pressed && { opacity: 0.5 }]}
          accessibilityRole="button"
        >
          <Text style={[styles.readAll, { color: colors.primary[600] }]}>Alle erledigt</Text>
        </Pressable>
      </View>

      <FlatList
        data={notifications}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        onRefresh={onRefresh}
        refreshing={refreshing}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
        }}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          isFetchingNextPage ? (
            <View style={styles.footer}>
              <ActivityIndicator size="small" color={colors.primary[600]} />
            </View>
          ) : undefined
        }
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexShrink: 1,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.medium,
    marginVertical: spacing.xxsmall,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    paddingBottom: spacing.xxsmall,
  },
  sectionTitle: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  readAll: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '600',
  },
  // 44pt to hit, pulled into the header's padding so the label keeps its place.
  // `hitSlop` alone did not help: Android only honours it inside the parent's
  // bounds, and this header is about 20dp tall — a near miss landed on the
  // panel behind it and the button did nothing.
  readAllBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.small,
    marginVertical: -spacing.small,
    marginRight: -spacing.small,
  },
  emptyText: {
    fontFamily: BODY_FONT,
    fontSize: 13,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.small,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  itemContent: { flex: 1, gap: 2 },
  itemTitle: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600' },
  itemBody: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 17 },
  itemTime: { fontFamily: BODY_FONT, fontSize: 10, marginTop: 2 },
  // 44pt to hit, pulled into the row's padding so the × keeps its place: a near
  // miss landed on the row and opened the notification instead.
  dismissBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -spacing.small,
    marginRight: -spacing.small,
  },
  footer: { paddingVertical: spacing.medium, alignItems: 'center' },
});
