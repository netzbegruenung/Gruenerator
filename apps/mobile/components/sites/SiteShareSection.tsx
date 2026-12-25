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
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput } from 'react-native';

import { useUserGroups } from '../../hooks/useGroups';
import {
  SiteMemberChangeError,
  useSiteGroups,
  useSiteMembers,
  useSiteSharingMutations,
} from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { useNoticeStore } from '../../stores/noticeStore';
import { BODY_FONT, borderRadius, spacing } from '../../theme';
import { DetailSection, Hint } from '../agentura/detail/DetailParts';
import { MenuActionSheet } from '../chat/MenuActionSheet';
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

type Menu = { kind: 'member'; member: SiteMember } | { kind: 'project'; share: SiteGroupShare };

/** From this many projects on, the picker gets a search field. */
const SEARCH_FROM = 8;

/**
 * The web editor's „Website teilen“ dialog as a section: people with their role and, for a
 * personal site, the projects it is shared into. Only direct memberships are edited here;
 * whoever comes through a project keeps the role the project gives.
 */
export function SiteShareSection({ site }: { site: SiteListItem }) {
  const theme = useTheme();
  const selfId = useAuthStore((s) => s.user?.id ?? null);
  const { shareProjects } = siteCapabilities(site);
  const members = useSiteMembers(site.id, true);
  const shares = useSiteGroups(site.id, shareProjects);
  const projects = useUserGroups();
  const { setRole, removeMember, setGroup, removeGroup } = useSiteSharingMutations(site.id);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const afterClose = useRef<(() => void) | null>(null);

  const fail = (fallback: string) => (error: Error) =>
    useNoticeStore.getState().show('error', errorText(error, fallback));
  const closeAdd = (then?: () => void) => {
    afterClose.current = then ?? null;
    setAdding(false);
  };

  // A role is a choice in place; removing someone still asks first.
  const confirmRemove = (title: string, message: string, action: string, run: () => void) =>
    Alert.alert(title, message, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: action, style: 'destructive', onPress: run },
    ]);

  const onMenu = (id: string) => {
    if (!menu) return;
    if (menu.kind === 'member') {
      const { member } = menu;
      if (id === 'remove') {
        confirmRemove(
          'Person entfernen?',
          `${member.displayName ?? 'Die Person'} kann die Website danach nicht mehr öffnen.`,
          'Entfernen',
          () =>
            removeMember.mutate(member.userId, {
              onError: fail('Die Person konnte nicht entfernt werden.'),
            })
        );
        return;
      }
      const role = siteRoleSchema.safeParse(id);
      if (role.success && role.data !== member.role) {
        setRole.mutate(
          { userId: member.userId, role: role.data },
          { onError: fail('Die Rolle konnte nicht geändert werden.') }
        );
      }
      return;
    }
    const { share } = menu;
    if (id === 'remove') {
      confirmRemove(
        'Nicht mehr teilen?',
        `Mitglieder von „${share.name}“ verlieren den Zugriff, den sie über das Projekt hatten.`,
        'Nicht mehr teilen',
        () =>
          removeGroup.mutate(share.groupId, {
            onError: fail('Die Freigabe konnte nicht entfernt werden.'),
          })
      );
      return;
    }
    const write = id === 'write';
    if (write !== share.write) {
      setGroup.mutate(
        { groupId: share.groupId, write },
        { onError: fail('Die Freigabe konnte nicht geändert werden.') }
      );
    }
  };

  const menuActions =
    menu?.kind === 'member'
      ? [
          ...siteRoleSchema.options.map((role) => ({
            id: role,
            title: SITE_ROLE_LABEL[role],
            state: menu.member.role === role ? ('on' as const) : ('off' as const),
          })),
          { id: 'remove', title: 'Entfernen', attributes: { destructive: true } },
        ]
      : menu?.kind === 'project'
        ? [
            {
              id: 'write',
              title: 'Bearbeiten',
              state: menu.share.write ? ('on' as const) : ('off' as const),
            },
            {
              id: 'read',
              title: 'Ansehen',
              state: menu.share.write ? ('off' as const) : ('on' as const),
            },
            { id: 'remove', title: 'Nicht mehr teilen', attributes: { destructive: true } },
          ]
        : [];

  const shared = shares.data ?? [];
  const sharedIds = new Set(shared.map((g) => g.groupId));
  const options = (projects.data ?? []).filter(
    (g) => !g.is_system && !g.archived_at && !sharedIds.has(g.id)
  );
  const needle = query.trim().toLocaleLowerCase('de-DE');
  const shown = needle
    ? options.filter((g) => g.name.toLocaleLowerCase('de-DE').includes(needle))
    : options;
  const chooser = <Ionicons name="chevron-expand" size={18} color={theme.textSecondary} />;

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
                  {...(direct
                    ? { onPress: () => setMenu({ kind: 'member', member }), accessory: chooser }
                    : {})}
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
                accessory={chooser}
                onPress={() => setMenu({ kind: 'project', share })}
              />
            ))}
            <ListRow
              icon="add"
              title="Mit Projekt teilen"
              disabled={options.length === 0}
              last
              onPress={() => {
                setQuery('');
                setAdding(true);
              }}
            />
          </ListGroup>
        </DetailSection>
      ) : null}

      <MenuActionSheet
        visible={menu !== null}
        theme={theme}
        heading={
          menu?.kind === 'member'
            ? (menu.member.displayName ?? 'Unbekannt')
            : menu?.kind === 'project'
              ? menu.share.name
              : undefined
        }
        actions={menuActions}
        onSelect={onMenu}
        onClose={() => setMenu(null)}
      />

      <BottomSheet
        visible={adding}
        onClose={() => closeAdd()}
        onDismissed={() => {
          const next = afterClose.current;
          afterClose.current = null;
          next?.();
        }}
        padded
        keyboardAvoiding
      >
        <DetailSection title="Mit Projekt teilen">
          {options.length >= SEARCH_FROM ? (
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Projekte suchen"
              placeholderTextColor={theme.textSecondary}
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="Projekte suchen"
              style={[styles.search, { color: theme.text, backgroundColor: theme.surface }]}
            />
          ) : null}
        </DetailSection>
        {/* The sheet caps its height but does not scroll; a long project list must. */}
        <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
          <ListGroup>
            {shown.map((g, i, all) => (
              <ListRow
                key={g.id}
                icon="people-outline"
                title={g.name}
                accessoryType="none"
                last={i === all.length - 1}
                onPress={() =>
                  closeAdd(() =>
                    setGroup.mutate(
                      { groupId: g.id, write: true },
                      { onError: fail('Die Website konnte nicht geteilt werden.') }
                    )
                  )
                }
              />
            ))}
          </ListGroup>
          {shown.length === 0 ? <Hint>Kein Projekt gefunden.</Hint> : null}
          <Hint>Mitglieder des Projekts können die Website danach bearbeiten.</Hint>
        </ScrollView>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  // 16 px and up: smaller text makes iOS zoom into a focused field.
  search: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    minHeight: 44,
    paddingHorizontal: spacing.small,
    borderRadius: borderRadius.medium,
  },
});
