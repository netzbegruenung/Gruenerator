import { type FriendId } from '@gruenerator/contracts';
import { friendPose, getFriend } from '@gruenerator/shared/agents';
import { useFriends } from '@gruenerator/shared/hooks';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { useEditFriendSettings } from '../../hooks/useEditFriendSettings';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, colors, HEADING_FONT_BOLD } from '../../theme';
import { routeWithParams } from '../../types/routes';
import { openFriendSettings } from '../settings/openSettings';

import { FriendFigure } from './FriendFigure';
import { useSlide } from './FriendRow';
import { useOpenFriendChat } from './useOpenFriendChat';

import type { useFriendStage } from './useFriendStage';

const TEXT: Record<FriendId, { role: string; invite: string }> = {
  assistenz: {
    role: 'Stellt dir morgens zusammen, was ansteht und was in den Medien läuft.',
    invite:
      'Gerade schreibt dir Groala nur, wenn du fragst. Schalte die Nachrichten ein, dann bekommst du morgens dein Tagesbriefing.',
  },
  social: {
    role: 'Schaut, was Grüne posten und welche Anlässe anstehen, und schlägt dir Posts vor.',
    invite:
      'Gerade schreibt dir Soli nur, wenn du fragst. Schalte die Nachrichten ein, dann meldet sich Soli, sobald es einen Anlass zum Posten gibt.',
  },
};

/** A failed load, said in the card where the content would be. */
export function FriendError({ text, onRetry }: { text: string; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.error}>
      <Text style={[styles.text, { color: theme.text }]}>{text}</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" style={styles.textButton}>
        <Text style={[styles.textButtonLabel, { color: theme.link }]}>Erneut versuchen</Text>
      </Pressable>
    </View>
  );
}

/**
 * One friend on the page: name, what it does, the figure standing on the edge
 * of the card, and the card with its rows. The last row is the switch for its
 * messages. Someone without this friend sees only the rows.
 */
export function FriendBlock({
  friendId,
  on,
  open,
  day,
  cardColor,
  stage,
  children,
}: {
  friendId: FriendId;
  /** Does it write by itself? */
  on: boolean;
  /** Is one of its rows open? Then the figure looks at it. */
  open: boolean;
  day: string;
  cardColor: string;
  stage: ReturnType<typeof useFriendStage>;
  children: ReactNode;
}) {
  const theme = useTheme();
  const router = useRouter();
  const slide = useSlide();
  const { title } = getFriend(friendId);
  const { role, invite } = TEXT[friendId];
  const friends = useFriends();
  const summary = friends.data?.find((friend) => friend.id === friendId);
  const { settings, set } = useEditFriendSettings(friendId);
  const openChat = useOpenFriendChat(({ threadId, agentId }) =>
    router.push(
      routeWithParams('/(focused)/chat-conversation', { threadId, agentId, from: 'friends' })
    )
  );

  const data = summary ? settings.data : undefined;
  const failed = !data && (friends.isError || (!!summary && settings.isError));
  const hidden = !!friends.data && !summary;
  const label = `Nachrichten von ${title}`;
  const paused = !!data && !data.proactive && data.pausedReason === 'failures';
  // Groalas Chat legt der Server an, Soli schreibt nur in einen schon geöffneten.
  const needsChat = !!data?.proactive && friendId === 'social' && !summary?.threadId;
  const note = paused
    ? 'Pausiert. Das Nachsehen ist mehrmals fehlgeschlagen.'
    : needsChat
      ? 'Öffne einmal euren Chat, sonst kann Soli dir nicht schreiben.'
      : data && !data.proactive
        ? invite
        : null;

  return (
    <Animated.View layout={slide}>
      {!hidden && (
        <View style={styles.header}>
          <Text style={[styles.name, { color: theme.text }]} accessibilityRole="header">
            {title}
          </Text>
          <Text style={[styles.role, { color: theme.text }]}>{role}</Text>
          <Pressable
            onPress={() => openChat.mutate(friendId)}
            disabled={openChat.isPending}
            accessibilityRole="button"
            accessibilityLabel={`${title} schreiben${summary?.unread ? ', neue Nachricht' : ''}`}
            style={({ pressed }) => [styles.write, pressed && styles.pressed]}
          >
            <Ionicons name="chatbubble-outline" size={18} color={colors.white} />
            <Text style={styles.writeLabel}>Schreiben</Text>
            {summary?.unread && <View style={styles.unread} />}
          </Pressable>
          {summary && (
            <FriendFigure
              friendId={friendId}
              pose={friendPose({
                friendId,
                off: !on,
                cheering: false,
                gesture: stage.gesture?.friendId === friendId ? stage.gesture.pose : null,
                open,
                day,
              })}
              visible={stage.visible[friendId]}
              moving={stage.moving}
              still={stage.still}
              onPress={() => stage.play(friendId, 'winkt')}
            />
          )}
        </View>
      )}

      <Animated.View
        layout={slide}
        style={[styles.card, { backgroundColor: cardColor, borderColor: theme.border }]}
      >
        {children}
        {failed ? (
          <View style={[styles.line, { borderColor: theme.border }]}>
            <FriendError
              text={`${title} ist gerade nicht erreichbar.`}
              onRetry={() => {
                if (friends.isError) void friends.refetch();
                if (settings.isError) void settings.refetch();
              }}
            />
          </View>
        ) : data ? (
          <Animated.View layout={slide} style={[styles.line, { borderColor: theme.border }]}>
            <View style={styles.messages}>
              <Text style={[styles.messagesTitle, { color: theme.text }]}>Nachrichten</Text>
              <Pressable
                onPress={() => openFriendSettings(friendId)}
                accessibilityRole="button"
                accessibilityLabel={`${label} anpassen`}
                style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
              >
                <Text style={[styles.textButtonLabel, { color: theme.link }]}>Anpassen</Text>
              </Pressable>
              {/* Wrapped as in the settings: iOS 26 draws a bare switch at the top of the row. */}
              <View>
                <Switch
                  value={data.proactive}
                  onValueChange={(proactive) => {
                    set({ proactive });
                    if (proactive) stage.play(friendId, 'jubelt');
                  }}
                  accessibilityLabel={label}
                  trackColor={{ true: colors.primary[600], false: colors.grey[300] }}
                />
              </View>
            </View>
            {note && (
              <Animated.View
                entering={stage.still ? undefined : FadeIn.duration(220)}
                exiting={stage.still ? undefined : FadeOut.duration(150)}
              >
                <Text style={[styles.text, styles.note, { color: theme.text }]}>{note}</Text>
              </Animated.View>
            )}
          </Animated.View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 118, paddingRight: 118, justifyContent: 'flex-end' },
  name: { fontFamily: HEADING_FONT_BOLD, fontSize: 27, lineHeight: 31, marginBottom: 4 },
  role: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 22, marginBottom: 10 },
  write: {
    alignSelf: 'flex-start',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: colors.primary[600],
    marginBottom: 14,
  },
  writeLabel: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '700', color: colors.white },
  unread: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#ffe500' },
  card: {
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    overflow: 'hidden',
  },
  line: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -18,
    paddingHorizontal: 18,
  },
  messages: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
  messagesTitle: { flex: 1, fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  text: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 22 },
  note: { paddingBottom: 16 },
  error: { paddingVertical: 12, alignItems: 'flex-start' },
  textButton: { minHeight: 44, justifyContent: 'center' },
  textButtonLabel: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
