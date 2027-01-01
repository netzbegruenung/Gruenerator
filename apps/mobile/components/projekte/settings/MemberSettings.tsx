import { type GroupAudience } from '@gruenerator/contracts';
import {
  DEFAULT_GROUP_EMAIL_NOTIFICATIONS,
  GROUP_EMAIL_NOTIFICATION_OPTIONS,
  PUBLIC_VISIBILITY_OPTIONS,
  useProjectToggles,
  useSetGroupVisibility,
} from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import { useRouter } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';

import {
  type GroupDetail,
  useLeaveGroup,
  useRegenerateJoinToken,
  useSetGroupEmailNotifications,
  useUpdateGroupInfo,
} from '../../../hooks/useGroups';
import { type ProjectPageData } from '../../../hooks/useProjectPage';
import { useNoticeStore } from '../../../stores/noticeStore';
import { ListRow } from '../../common';
import { ProjectCard } from '../ProjectList';
import { canEditCollaboration, canLeaveProject, canShareInviteLink } from '../settingsRules';

import { AdvancedSettings, ChoiceSetting, SettingHint, SwitchSetting } from './SettingRows';

const PRIVATE = 'private';
const VISIBILITY_OPTIONS: readonly { value: GroupAudience | typeof PRIVATE; label: string }[] = [
  { value: PRIVATE, label: 'Nur Mitglieder' },
  ...PUBLIC_VISIBILITY_OPTIONS,
];
const SHARE_OPTIONS = [
  { value: 'members', label: 'Alle Mitglieder' },
  { value: 'admins', label: 'Nur Admins' },
] as const;

const fail = (error: Error) => useNoticeStore.getState().show('error', error.message);

/**
 * Unter der Mitgliederliste, wie im Mitglieder-Dialog im Web: für Admins, was
 * Mitglieder dürfen und wer das Projekt findet, für alle E-Mails und Verlassen.
 * Speichert sofort.
 */
export function MemberSettings({
  project,
  group,
}: {
  project: ProjectPageData;
  group: GroupDetail;
}) {
  const router = useRouter();
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
  const email = useSetGroupEmailNotifications(project.id);
  const leave = useLeaveGroup();
  const emailLevel =
    (email.isPending ? email.variables : project.membership?.email_notifications) ??
    DEFAULT_GROUP_EMAIL_NOTIFICATIONS;
  const showEmails = !project.isSystem && project.hasOthers;

  const confirmLeave = () =>
    Alert.alert(
      'Projekt verlassen',
      'Du verlierst den Zugriff auf alle Inhalte dieses Projekts. Das Projekt selbst, deine eigenen Inhalte und deine Team-Chats im Projekt bleiben bestehen. Ein erneuter Beitritt ist nur über eine neue Einladung möglich.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Verlassen',
          style: 'destructive',
          onPress: () =>
            leave.mutate(project.id, {
              onSuccess: () => router.dismissTo('/projekte'),
              onError: fail,
            }),
        },
      ]
    );

  return (
    <>
      {showEmails ? (
        <View style={styles.block}>
          <ProjectCard>
            <ChoiceSetting
              title="E-Mails aus dem Projekt"
              value={emailLevel}
              options={GROUP_EMAIL_NOTIFICATION_OPTIONS}
              onChange={(level) => email.mutate(level, { onError: fail })}
              disabled={email.isPending}
              last
            />
          </ProjectCard>
          <SettingHint>Gilt nur für dich. In der Glocke siehst du weiterhin alles.</SettingHint>
        </View>
      ) : null}
      {canEditCollaboration(group, project.isAdmin) ? (
        <AdminSettings project={project} group={group} />
      ) : null}
      {canLeaveProject(group, currentUserId) ? (
        <ProjectCard>
          <ListRow
            icon="log-out-outline"
            title="Projekt verlassen"
            destructive
            accessoryType="none"
            last
            disabled={leave.isPending}
            onPress={confirmLeave}
          />
        </ProjectCard>
      ) : null}
    </>
  );
}

function AdminSettings({ project, group }: { project: ProjectPageData; group: GroupDetail }) {
  const updateInfo = useUpdateGroupInfo(project.id);
  const setVisibility = useSetGroupVisibility(project.id);
  const renewLink = useRegenerateJoinToken(project.id);
  const toggles = useProjectToggles({
    groupId: project.id,
    chatsShared: group.chats_shared_default !== false,
    shareWrite: group.share_write_default !== false,
    austausch: group.austausch_enabled !== false,
    onErrorMessage: (message) => useNoticeStore.getState().show('error', message),
  });
  // Am Handy stehen alle Schalter hier: die Widgets sind dort nur Zeilen.
  const shown = [
    ...(project.showChats ? [toggles.chats] : []),
    toggles.workplace,
    toggles.austausch,
  ];
  const sharePolicy = group.share_policy === 'admins' ? 'admins' : 'members';
  const visibility = group.is_public ? (group.audience ?? 'all') : PRIVATE;
  const canRenewLink = canShareInviteLink(group, project.isAdmin);

  const confirmRenewLink = () =>
    Alert.alert(
      'Einladungslink erneuern',
      'Der bisherige Link wird ungültig, auch in schon verschickten Einladungen.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Erneuern',
          onPress: () =>
            renewLink.mutate(undefined, {
              onSuccess: () =>
                useNoticeStore.getState().show('success', 'Neuer Einladungslink aktiv.'),
              onError: fail,
            }),
        },
      ]
    );

  return (
    <AdvancedSettings
      active={[
        ...(sharePolicy === 'admins' ? ['Nur Admins teilen'] : []),
        ...PUBLIC_VISIBILITY_OPTIONS.filter((o) => o.value === visibility).map((o) => o.label),
        ...shown.filter((t) => !t.checked).map((t) => `${t.label}: aus`),
      ]}
    >
      <ProjectCard>
        <ChoiceSetting
          title="Teilen und Beiträge schreiben"
          value={sharePolicy}
          options={SHARE_OPTIONS}
          onChange={(next) => updateInfo.mutate({ sharePolicy: next }, { onError: fail })}
          disabled={updateInfo.isPending}
        />
        <ChoiceSetting
          title="Sichtbarkeit"
          value={visibility}
          options={VISIBILITY_OPTIONS}
          onChange={(next) =>
            setVisibility.mutate(
              next === PRIVATE
                ? { is_public: false, audience: group.audience ?? 'all' }
                : { is_public: true, audience: next },
              { onError: fail }
            )
          }
          disabled={setVisibility.isPending}
        />
        {shown.map((toggle, i) => (
          <SwitchSetting
            key={toggle.label}
            title={toggle.label}
            hint={toggle.hint}
            value={toggle.checked}
            onChange={toggle.onChange}
            disabled={toggle.disabled}
            last={!canRenewLink && i === shown.length - 1}
          />
        ))}
        {canRenewLink ? (
          <ListRow
            dense
            quiet
            title="Einladungslink erneuern"
            value="Der bisherige Link wird ungültig."
            accessoryType="none"
            disabled={renewLink.isPending}
            onPress={confirmRenewLink}
            last
          />
        ) : null}
      </ProjectCard>
      <SettingHint>Bei öffentlichen Projekten können andere den Beitritt anfragen.</SettingHint>
    </AdvancedSettings>
  );
}

const styles = StyleSheet.create({ block: { gap: 8 } });
