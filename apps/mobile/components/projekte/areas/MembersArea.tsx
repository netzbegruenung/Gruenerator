import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import {
  useRemoveGroupMember,
  useUpdateMemberRole,
  type GroupMember,
} from '../../../hooks/useGroups';
import { type ProjectPageData } from '../../../hooks/useProjectPage';
import { useTheme } from '../../../hooks/useTheme';
import { useNoticeStore } from '../../../stores/noticeStore';
import { BODY_FONT } from '../../../theme';
import { roleLabel } from '../../../utils/groups';
import { MenuActionSheet } from '../../chat/MenuActionSheet';
import { ListRow, SkeletonRows } from '../../common';
import { ProfileAvatar } from '../../common/ProfileAvatar';
import { ProjectCard } from '../ProjectList';
import { MemberSettings } from '../settings/MemberSettings';
import {
  buildMemberActions,
  canChangeMemberRole,
  MAKE_ADMIN_ID,
  REMOVE_MEMBER_ID,
} from '../settingsRules';

const nameOf = (m: GroupMember) => m.display_name ?? m.first_name ?? m.email ?? 'Mitglied';

/** Wer im Projekt ist (Admins ändern Rollen und entfernen), darunter die Einstellungen dazu. */
export function MembersArea({ project }: { project: ProjectPageData }) {
  const theme = useTheme();
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
  const [menuMember, setMenuMember] = useState<GroupMember | null>(null);
  const roleMutation = useUpdateMemberRole(project.id);
  const removeMutation = useRemoveGroupMember(project.id);
  const fail = (error: Error) => useNoticeStore.getState().show('error', error.message);

  const selectAction = (actionId: string) => {
    if (!menuMember) return;
    const target = menuMember;
    if (actionId === REMOVE_MEMBER_ID) {
      Alert.alert(
        'Mitglied entfernen',
        `${nameOf(target)} verliert den Zugriff auf dieses Projekt. Team-Chats bleiben im Projekt.`,
        [
          { text: 'Abbrechen', style: 'cancel' },
          {
            text: 'Entfernen',
            style: 'destructive',
            onPress: () => removeMutation.mutate(target.user_id, { onError: fail }),
          },
        ]
      );
      return;
    }
    roleMutation.mutate(
      { memberId: target.user_id, role: actionId === MAKE_ADMIN_ID ? 'admin' : 'member' },
      { onError: fail }
    );
  };

  if (project.membersQuery.isPending) return <SkeletonRows count={3} leading={44} />;
  if (project.members.length === 0) {
    return (
      <Text style={[styles.empty, { color: theme.textSecondary }]}>Keine Mitglieder gefunden.</Text>
    );
  }
  return (
    <>
      <ProjectCard>
        {project.members.map((member, i) => (
          <ListRow
            key={member.user_id}
            leading={
              <ProfileAvatar
                size="small"
                userId={member.user_id}
                displayName={member.display_name ?? member.first_name}
                email={member.email ?? ''}
              />
            }
            title={nameOf(member)}
            value={roleLabel(member.role)}
            last={i === project.members.length - 1}
            {...(canChangeMemberRole(
              project.isAdmin,
              member.user_id,
              currentUserId,
              project.group?.created_by
            ) && {
              onPress: () => setMenuMember(member),
              accessory: (
                <Ionicons name="ellipsis-horizontal" size={20} color={theme.textSecondary} />
              ),
            })}
          />
        ))}
      </ProjectCard>
      {project.group ? <MemberSettings project={project} group={project.group} /> : null}
      <MenuActionSheet
        visible={menuMember !== null}
        theme={theme}
        heading={menuMember ? nameOf(menuMember) : ''}
        actions={menuMember ? buildMemberActions(menuMember.role) : []}
        onSelect={selectAction}
        onClose={() => setMenuMember(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  empty: { fontFamily: BODY_FONT, fontSize: 15 },
});
