import {
  countOpenConfirmCards,
  requestFriendVisitNow,
  useConfirmActionStore,
  useConfirmCard,
  type ConfirmActionData,
  type ConfirmOutcomeHandler,
} from '@gruenerator/chat';
import { GROUPS_QUERY_KEY } from '@gruenerator/shared/groups';
import { FRIENDS_LIST_KEY } from '@gruenerator/shared/hooks';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';

import { colors, spacing, borderRadius, BODY_FONT, chatType } from '../../theme';
import { actionUrlIsOpenable, actionUrlLabel, actionUrlToRoute } from '../../utils/actionUrl';

import type { Theme } from '../../theme/colors';

// Native counterpart of web's ConfirmActionCard: chat proposes an action
// (save as doc, modify board, share); the user confirms or rejects, the
// shared confirmChatAction helper does the POST.
const ICON_MAP: Record<ConfirmActionData['type'], IoniconsIconName> = {
  save_as_doc: 'document-text-outline',
  modify_doc: 'pencil-outline',
  modify_board: 'grid-outline',
  share_doc: 'share-social-outline',
  create_group: 'people-outline',
  join_group: 'person-add-outline',
  add_cloud_connection: 'cloud-outline',
  attach_wolke_folder: 'folder-open-outline',
  set_notebook_visibility: 'eye-outline',
  share_notebook: 'share-social-outline',
  set_group_visibility: 'eye-outline',
  add_project_text: 'document-text-outline',
  create_recurring_task: 'repeat-outline',
  create_user_agent: 'sparkles-outline',
  share_user_agent: 'share-social-outline',
  share_text_form: 'share-social-outline',
  apply_canvas_deck_edit: 'easel-outline',
  create_antragsgruen_site: 'clipboard-outline',
  create_antragsgruen_motion: 'clipboard-outline',
  set_antragsgruen_agenda: 'list-outline',
  edit_doc_text: 'create-outline',
  wolke_reorganize: 'folder-open-outline',
  change_friend_settings: 'settings-outline',
  create_site_form: 'albums-outline',
};

/**
 * Nur diese beiden ändern die eigene Mitgliedschaftsliste und machen damit die
 * zwischengespeicherte Projektliste falsch — etwas IN eine Gruppe zu teilen
 * nicht.
 */
const GROUP_LIST_CHANGING_TYPES: ReadonlySet<ConfirmActionData['type']> = new Set([
  'create_group',
  'join_group',
]);

function useOutcomeHandler(): ConfirmOutcomeHandler {
  const queryClient = useQueryClient();
  return useCallback(
    (action, outcome) => {
      // `confirmChatAction` POSTet an React Query vorbei, und `useUserGroups`
      // hält seine Antwort zwei Minuten für frisch — ohne das hier zeigt die
      // Projektliste das eben angelegte Projekt so lange nicht.
      if (outcome.status !== 'confirmed') return;
      if (GROUP_LIST_CHANGING_TYPES.has(action.type)) {
        void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      }
      // Wie auf der Einstellungsseite: ein eben eingeschalteter Friend schreibt gleich.
      if (action.type === 'change_friend_settings') {
        void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
        requestFriendVisitNow();
      }
    },
    [queryClient]
  );
}

/**
 * Alle Bestätigungskarten einer Antwort (Gegenstück zu `ConfirmActionList` im
 * Web). Ab zwei offenen gibt es „Alle bestätigen".
 */
export function ConfirmActionList({
  actions,
  theme,
}: {
  actions: ConfirmActionData[];
  theme: Theme;
}) {
  const onOutcome = useOutcomeHandler();
  const cards = useConfirmActionStore((s) => s.cards);
  const confirmAll = useConfirmActionStore((s) => s.confirmAll);
  const open = countOpenConfirmCards(cards, actions);
  const busy = actions.some((a) => cards[a.actionId]?.status === 'loading');

  return (
    <View>
      {open >= 2 && (
        <Pressable
          onPress={() => void confirmAll(actions, onOutcome)}
          disabled={busy}
          style={[
            styles.confirmButton,
            styles.confirmAll,
            { backgroundColor: colors.primary[600] },
          ]}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={colors.white} />
          ) : (
            <Ionicons name="checkmark-done" size={15} color={colors.white} />
          )}
          <Text style={styles.confirmLabel}>Alle bestätigen ({open})</Text>
        </Pressable>
      )}
      {actions.map((action) => (
        <ConfirmActionCard
          key={action.actionId}
          action={action}
          theme={theme}
          onOutcome={onOutcome}
        />
      ))}
    </View>
  );
}

function ConfirmActionCard({
  action,
  theme,
  onOutcome,
}: {
  action: ConfirmActionData;
  theme: Theme;
  onOutcome: ConfirmOutcomeHandler;
}) {
  const router = useRouter();
  const { status, url, error: errorMessage } = useConfirmCard(action);
  const decide = useConfirmActionStore((s) => s.decide);
  const reset = useConfirmActionStore((s) => s.reset);
  const resultUrl = status === 'confirmed' ? (url ?? null) : null;
  // The designs are drawn by the web; a card from there can only be discarded here.
  const needsWeb = action.type === 'create_site_form';

  const handleConfirm = useCallback(
    (confirmed: boolean) => decide(action, confirmed, onOutcome),
    [action, decide, onOutcome]
  );

  const openResult = useCallback(() => {
    if (!resultUrl) return;
    router.push(actionUrlToRoute(resultUrl));
  }, [resultUrl, router]);

  if (status === 'confirmed') {
    const canOpen = resultUrl !== null && actionUrlIsOpenable(resultUrl);
    return (
      <Pressable
        onPress={openResult}
        disabled={!canOpen}
        style={[styles.badge, { backgroundColor: theme.surface, borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canOpen }}
      >
        <Ionicons name="checkmark" size={14} color={colors.primary[600]} />
        <Text style={[styles.badgeText, { color: theme.text }]}>{action.title}</Text>
        {canOpen && (
          <Text style={[styles.badgeLink, { color: colors.primary[600] }]}>
            {actionUrlLabel(resultUrl)}
          </Text>
        )}
      </Pressable>
    );
  }

  if (status === 'rejected' || status === 'expired') {
    return (
      <View style={[styles.badge, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Ionicons name="close" size={14} color={theme.textSecondary} />
        <Text style={[styles.badgeText, { color: theme.textSecondary }]}>
          {status === 'rejected' ? 'Abgebrochen' : 'Aktion abgelaufen'}
        </Text>
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={[styles.card, { borderColor: colors.error[500], backgroundColor: theme.card }]}>
        <Text style={[styles.errorText, { color: colors.error[500] }]}>{errorMessage}</Text>
        <Pressable
          onPress={() => reset(action.actionId)}
          style={[styles.cancelButton, { borderColor: theme.border }]}
          accessibilityRole="button"
        >
          <Text style={[styles.cancelLabel, { color: theme.text }]}>Erneut versuchen</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.card, { borderColor: theme.cardBorder, backgroundColor: theme.card }]}>
      <View style={styles.header}>
        <Ionicons name={ICON_MAP[action.type]} size={18} color={colors.primary[600]} />
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: theme.text }]}>{action.title}</Text>
          {action.description ? (
            <Text style={[styles.description, { color: theme.textSecondary }]}>
              {action.description}
            </Text>
          ) : null}
        </View>
      </View>

      {action.metadata.length > 0 && (
        <View style={styles.metaRow}>
          {action.metadata.map((m) => (
            <Text key={m.key} style={[styles.metaItem, { color: theme.textSecondary }]}>
              {m.key}: <Text style={{ color: theme.text }}>{m.value}</Text>
            </Text>
          ))}
        </View>
      )}

      {needsWeb && (
        <Text style={[styles.description, { color: theme.textSecondary }]}>
          Öffne diesen Chat im Web, um ein Design zu wählen.
        </Text>
      )}

      <View style={styles.buttons}>
        {!needsWeb && (
          <Pressable
            onPress={() => void handleConfirm(true)}
            disabled={status === 'loading'}
            style={[styles.confirmButton, { backgroundColor: colors.primary[600] }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: status === 'loading' }}
          >
            {status === 'loading' ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Ionicons name="checkmark" size={15} color={colors.white} />
            )}
            <Text style={styles.confirmLabel}>{action.confirmLabel}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => void handleConfirm(false)}
          disabled={status === 'loading'}
          style={[styles.cancelButton, { borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityState={{ disabled: status === 'loading' }}
        >
          <Text style={[styles.cancelLabel, { color: theme.text }]}>{action.cancelLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginVertical: spacing.xsmall,
    padding: spacing.small,
    borderRadius: borderRadius.medium,
    borderWidth: 1,
    gap: spacing.xsmall,
  },
  header: {
    flexDirection: 'row',
    gap: spacing.xsmall,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...chatType.chatTitle,
    fontWeight: '600',
  },
  description: {
    ...chatType.chatSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.small,
    marginLeft: spacing.large,
  },
  metaItem: {
    ...chatType.chatMeta,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.xsmall,
    marginLeft: spacing.large,
  },
  confirmAll: {
    alignSelf: 'flex-start',
    marginTop: spacing.xsmall,
  },
  confirmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxsmall,
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.xxsmall,
    borderRadius: borderRadius.full,
  },
  confirmLabel: {
    ...chatType.chatSecondary,
    color: colors.white,
    fontFamily: BODY_FONT,
    fontWeight: '600',
  },
  cancelButton: {
    justifyContent: 'center',
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.xxsmall,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  cancelLabel: {
    ...chatType.chatSecondary,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxsmall,
    alignSelf: 'flex-start',
    marginVertical: spacing.xsmall,
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.xxsmall,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  badgeText: {
    ...chatType.chatSecondary,
    fontWeight: '600',
  },
  badgeLink: {
    ...chatType.chatSecondary,
    fontWeight: '600',
  },
  errorText: {
    ...chatType.chatSecondary,
  },
});
