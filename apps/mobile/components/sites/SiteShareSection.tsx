import {
  SITE_ROLE_LABEL,
  siteCapabilities,
  siteMemberErrorMessage,
  siteRoleSchema,
  type SiteGroupShare,
  type SiteListItem,
  type SiteMember,
} from '@gruenerator/contracts';
import { useAuthStore } from '@gruenerator/shared/stores';
import { useRef, useState } from 'react';
import { ScrollView } from 'react-native';

import { useUserGroups } from '../../hooks/useGroups';
import {
  SiteMemberChangeError,
  useSiteGroups,
  useSiteMembers,
  useSiteSharingMutations,
} from '../../hooks/useSites';
import { useNoticeStore } from '../../stores/noticeStore';
import { DetailSection, Hint } from '../agentura/detail/DetailParts';
import { BottomSheet } from '../common/BottomSheet';
import { ListGroup, ListRow } from '../common/ListRow';

function errorText(error: Error, fallback: string): string {
  if (
    error instanceof SiteMemberChangeError &&
    (error.code === 'last_admin' || error.code === 'not_eligible')
  ) {
    return siteMemberErrorMessage(error.code);
  }
  return fallback;
}

type Sheet =
  | { kind: 'member'; member: SiteMember }
  | { kind: 'project'; share: SiteGroupShare }
  | { kind: 'add' };

/**
 * The web editor's „Website teilen“ dialog as a section: people with their role and, for a
 * personal site, the projects it is shared into. Only direct memberships are edited here;
 * whoever comes through a project keeps the role the project gives.
 */
export function SiteShareSection({ site }: { site: SiteListItem }) {
  const selfId = useAuthStore((s) => s.user?.id ?? null);
  const { shareProjects } = siteCapabilities(site);
  const members = useSiteMembers(site.id, true);
  const shares = useSiteGroups(site.id, shareProjects);
  const projects = useUserGroups();
  const { setRole, removeMember, setGroup, removeGroup } = useSiteSharingMutations(site.id);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const afterClose = useRef<(() => void) | null>(null);

  const fail = (fallback: string) => (error: Error) =>
    useNoticeStore.getState().show('error', errorText(error, fallback));
  const close = (then?: () => void) => {
    afterClose.current = then ?? null;
    setSheet(null);
  };

  const shared = shares.data ?? [];
  const sharedIds = new Set(shared.map((g) => g.groupId));
  const options = (projects.data ?? []).filter(
    (g) => !g.is_system && !g.archived_at && !sharedIds.has(g.id)
  );

  return (
    <>
      <DetailSection title="Personen">
        {members.isLoading ? <Hint>Wird geladen …</Hint> : null}
        {members.isError ? (
          <Hint tone="error">Die Mitglieder konnten nicht geladen werden.</Hint>
        ) : null}
        {members.data ? (
          <ListGroup>
            {members.data.map((member, i, all) => {
              const name = `${member.displayName ?? 'Unbekannt'}${member.userId === selfId ? ' (du)' : ''}`;
              const direct = member.source === 'member';
              return (
                <ListRow
                  key={`${member.userId}-${member.source}-${member.groupId ?? ''}`}
                  icon="person-outline"
                  title={name}
                  value={
                    direct
                      ? SITE_ROLE_LABEL[member.role]
                      : `${SITE_ROLE_LABEL[member.role]} · über Projekt`
                  }
                  last={i === all.length - 1}
                  {...(direct ? { onPress: () => setSheet({ kind: 'member', member }) } : {})}
                />
              );
            })}
          </ListGroup>
        ) : null}
      </DetailSection>

      {shareProjects ? (
        <DetailSection title="Projekte">
          {shares.isError ? (
            <Hint tone="error">Die Projekte konnten nicht geladen werden.</Hint>
          ) : null}
          <ListGroup>
            {shared.map((share) => (
              <ListRow
                key={share.groupId}
                icon="people-outline"
                title={share.name}
                value={share.write ? 'Bearbeiten' : 'Ansehen'}
                onPress={() => setSheet({ kind: 'project', share })}
              />
            ))}
            <ListRow
              icon="add"
              title="Mit Projekt teilen"
              disabled={options.length === 0}
              last
              onPress={() => setSheet({ kind: 'add' })}
            />
          </ListGroup>
        </DetailSection>
      ) : null}

      <BottomSheet
        visible={sheet !== null}
        onClose={() => close()}
        onDismissed={() => {
          const next = afterClose.current;
          afterClose.current = null;
          next?.();
        }}
        padded
      >
        {sheet?.kind === 'member' ? (
          <DetailSection title={sheet.member.displayName ?? 'Unbekannt'}>
            <ListGroup>
              {siteRoleSchema.options.map((role) => (
                <ListRow
                  key={role}
                  title={SITE_ROLE_LABEL[role]}
                  dense
                  selected={sheet.member.role === role}
                  onPress={() =>
                    close(() =>
                      setRole.mutate(
                        { userId: sheet.member.userId, role },
                        { onError: fail('Die Rolle konnte nicht geändert werden.') }
                      )
                    )
                  }
                />
              ))}
              <ListRow
                icon="person-remove-outline"
                title="Entfernen"
                destructive
                last
                onPress={() =>
                  close(() =>
                    removeMember.mutate(sheet.member.userId, {
                      onError: fail('Die Person konnte nicht entfernt werden.'),
                    })
                  )
                }
              />
            </ListGroup>
          </DetailSection>
        ) : null}

        {sheet?.kind === 'project' ? (
          <DetailSection title={sheet.share.name}>
            <ListGroup>
              {[true, false].map((write) => (
                <ListRow
                  key={String(write)}
                  title={write ? 'Bearbeiten' : 'Ansehen'}
                  dense
                  selected={sheet.share.write === write}
                  onPress={() =>
                    close(() =>
                      setGroup.mutate(
                        { groupId: sheet.share.groupId, write },
                        { onError: fail('Die Freigabe konnte nicht geändert werden.') }
                      )
                    )
                  }
                />
              ))}
              <ListRow
                icon="close-circle-outline"
                title="Nicht mehr teilen"
                destructive
                last
                onPress={() =>
                  close(() =>
                    removeGroup.mutate(sheet.share.groupId, {
                      onError: fail('Die Freigabe konnte nicht entfernt werden.'),
                    })
                  )
                }
              />
            </ListGroup>
          </DetailSection>
        ) : null}

        {sheet?.kind === 'add' ? (
          // The sheet caps its height but does not scroll; a long project list must.
          <ScrollView style={{ flexShrink: 1 }}>
            <DetailSection title="Mit Projekt teilen">
              <ListGroup>
                {options.map((g, i, all) => (
                  <ListRow
                    key={g.id}
                    icon="people-outline"
                    title={g.name}
                    last={i === all.length - 1}
                    onPress={() =>
                      close(() =>
                        setGroup.mutate(
                          { groupId: g.id, write: true },
                          { onError: fail('Die Website konnte nicht geteilt werden.') }
                        )
                      )
                    }
                  />
                ))}
              </ListGroup>
              <Hint>Mitglieder des Projekts können die Website danach bearbeiten.</Hint>
            </DetailSection>
          </ScrollView>
        ) : null}
      </BottomSheet>
    </>
  );
}
