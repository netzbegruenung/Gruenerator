import { type GroupEmailNotifications } from '@gruenerator/contracts';
import {
  DEFAULT_GROUP_EMAIL_NOTIFICATIONS,
  GROUP_EMAIL_NOTIFICATION_OPTIONS,
} from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { Alert, View, Text, StyleSheet, ScrollView } from 'react-native';

import { ListGroup, ListRow, SkeletonRows } from '../../../../components/common';
import { SubpageScreen } from '../../../../components/navigation/SubpageScreen';
import { useProjectSurface } from '../../../../components/projekte/projectSurface';
import { useProjekteTone } from '../../../../components/projekte/projekteTone';
import { canLeaveProject, canShareInviteLink } from '../../../../components/projekte/settingsRules';
import { shareProjectInvite } from '../../../../components/projekte/shareInvite';
import { GroupAvatar } from '../../../../components/workplace/GroupAvatar';
import {
  useGroupDetails,
  useLeaveGroup,
  useRegenerateJoinToken,
  useSetGroupArchived,
  useSetGroupEmailNotifications,
} from '../../../../hooks/useGroups';
import { useTheme } from '../../../../hooks/useTheme';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { spacing, typography, borderRadius, BODY_FONT } from '../../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../../theme/layout';
import { roleLabel } from '../../../../utils/groups';

/**
 * „Einstellungen" eines Projekts: E-Mails (alle), Name und Beschreibung,
 * Einladungslink und Archiv (Admins), Verlassen (nicht für die Ersteller*in).
 * Mitglieder stehen in ihrem Bereich (`[bereich].tsx`), Name, Bild und
 * Einladen auch im Projektmenü. Im Web bleiben: Projekt anlegen, Links
 * bearbeiten, Widgets anpassen, Löschen, öffentliche Projekte,
 * Beitrittsanfragen und Sichtbarkeit.
 */
export default function ProjektInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const surface = useProjectSurface();
  const tone = useProjekteTone();
  const router = useRouter();
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);

  const detailsQuery = useGroupDetails(id);

  const group = detailsQuery.data?.group;
  const membership = detailsQuery.data?.membership;

  const isAdmin = !!membership?.isAdmin;
  const emailMutation = useSetGroupEmailNotifications(id ?? '');
  const archiveMutation = useSetGroupArchived(id ?? '');
  const leaveMutation = useLeaveGroup();
  const renewLinkMutation = useRegenerateJoinToken(id ?? '');
  const emailLevel =
    (emailMutation.isPending ? emailMutation.variables : membership?.email_notifications) ??
    DEFAULT_GROUP_EMAIL_NOTIFICATIONS;
  const canShareLink = !!group && canShareInviteLink(group, isAdmin);
  const canLeave = !!group && canLeaveProject(group, currentUserId);
  const fail = (error: Error) => useNoticeStore.getState().show('error', error.message);

  const chooseEmailLevel = (level: GroupEmailNotifications) => {
    if (level === emailLevel || emailMutation.isPending) return;
    emailMutation.mutate(level, { onError: fail });
  };

  const shareInvite = () => {
    if (group) shareProjectInvite(group, fail);
  };

  const confirmRenewLink = () =>
    Alert.alert(
      'Einladungslink erneuern',
      'Der bisherige Link wird ungültig, auch in schon verschickten Einladungen.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Erneuern',
          onPress: () =>
            renewLinkMutation.mutate(undefined, {
              onError: fail,
            }),
        },
      ]
    );

  const confirmLeave = () => {
    if (!id) return;
    Alert.alert(
      'Projekt verlassen',
      'Du verlierst den Zugriff auf alle Inhalte dieses Projekts. Das Projekt selbst, deine eigenen Inhalte und deine Team-Chats im Projekt bleiben bestehen. Ein erneuter Beitritt ist nur über eine neue Einladung möglich.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Verlassen',
          style: 'destructive',
          onPress: () =>
            leaveMutation.mutate(id, {
              onSuccess: () => router.dismissTo('/projekte'),
              onError: fail,
            }),
        },
      ]
    );
  };

  const section = (title: string, body: ReactNode): ReactNode => (
    <View style={styles.section}>
      <Text
        style={[styles.sectionTitle, { color: theme.textSecondary }]}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {body}
    </View>
  );

  return (
    <SubpageScreen pageColor={surface.page} title={group?.name ?? 'Projekt'}>
      <ScrollView
        contentContainerStyle={[styles.column, styles.scrollContent]}
        showsVerticalScrollIndicator={false}
      >
        {group ? (
          <View style={styles.hero}>
            <GroupAvatar
              groupId={group.id}
              name={group.name}
              avatarUrl={group.avatar_url}
              size={72}
            />
            <Text style={[styles.groupName, { color: theme.text }]}>{group.name}</Text>
            <View style={[styles.roleBadge, { backgroundColor: tone.soft }]}>
              <Text style={[styles.roleBadgeText, { color: tone.accent }]}>
                {roleLabel(membership?.isAdmin ? 'admin' : (membership?.role ?? 'member'))}
              </Text>
            </View>
          </View>
        ) : detailsQuery.isError ? (
          <Text style={[styles.emptyLine, { color: theme.textSecondary }]}>
            Das Projekt konnte nicht geladen werden.
          </Text>
        ) : (
          <SkeletonRows count={2} leading={44} />
        )}

        {group && !group.is_system
          ? section(
              'E-Mails aus diesem Projekt',
              <>
                <ListGroup>
                  {GROUP_EMAIL_NOTIFICATION_OPTIONS.map((option, index) => (
                    <ListRow
                      key={option.value}
                      title={option.label}
                      value={option.description}
                      valueLines={2}
                      selected={emailLevel === option.value}
                      onPress={() => chooseEmailLevel(option.value)}
                      disabled={emailMutation.isPending}
                      last={index === GROUP_EMAIL_NOTIFICATION_OPTIONS.length - 1}
                    />
                  ))}
                </ListGroup>
                <Text style={[styles.footer, { color: theme.textSecondary }]}>
                  Im Grünerator selbst erscheint weiterhin alles in der Glocke.
                </Text>
              </>
            )
          : null}

        {group && isAdmin
          ? section(
              'Verwaltung',
              <ListGroup>
                <ListRow
                  icon="create-outline"
                  title="Name und Beschreibung bearbeiten"
                  last={group.is_system === true && !canShareLink}
                  onPress={() =>
                    router.push({
                      pathname: '/(focused)/projekte/[id]/bearbeiten',
                      params: { id: id ?? '' },
                    })
                  }
                />
                {canShareLink ? (
                  <>
                    <ListRow
                      icon="share-outline"
                      title="Einladungslink teilen"
                      onPress={shareInvite}
                    />
                    <ListRow
                      icon="refresh-outline"
                      title="Einladungslink erneuern"
                      last={group.is_system === true}
                      onPress={confirmRenewLink}
                    />
                  </>
                ) : null}
                {group.is_system ? null : (
                  <ListRow
                    icon="archive-outline"
                    title={group.archived_at ? 'Projekt wiederherstellen' : 'Projekt archivieren'}
                    last
                    disabled={archiveMutation.isPending}
                    onPress={() => archiveMutation.mutate(!group.archived_at, { onError: fail })}
                  />
                )}
              </ListGroup>
            )
          : null}

        {group?.description
          ? section(
              'Über das Projekt',
              <View style={[styles.card, { backgroundColor: theme.card }]}>
                <Text style={[styles.description, { color: theme.text }]}>{group.description}</Text>
              </View>
            )
          : null}

        {canLeave && (
          <ListGroup>
            <ListRow
              icon="log-out-outline"
              title="Projekt verlassen"
              destructive
              last
              disabled={leaveMutation.isPending}
              onPress={confirmLeave}
            />
          </ListGroup>
        )}
      </ScrollView>
    </SubpageScreen>
  );
}

const styles = StyleSheet.create({
  // Reading measure on a tablet; a phone is narrower than the cap anyway.
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  scrollContent: {
    paddingHorizontal: spacing.medium,
    paddingBottom: spacing.xxlarge * 2,
    gap: spacing.xlarge,
  },
  hero: {
    alignItems: 'center',
    gap: spacing.small,
    paddingTop: spacing.medium,
    paddingBottom: spacing.xsmall,
  },
  groupName: { ...typography.h2, textAlign: 'center' },
  roleBadge: {
    paddingHorizontal: spacing.small,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  roleBadgeText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700' },
  card: { borderRadius: 16, padding: 16 },
  description: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 22 },
  section: { gap: spacing.small },
  sectionTitle: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: spacing.xsmall,
  },
  footer: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: spacing.xsmall,
  },
  emptyLine: { fontFamily: BODY_FONT, fontSize: 14 },
});
