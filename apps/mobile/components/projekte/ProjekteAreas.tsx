import { useUserLandesverbaende } from '@gruenerator/chat';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { pickRecentEntries, sortGroups, splitArchivedGroups } from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import { sortByUsage } from '@gruenerator/shared/utils';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { MOBILE_SYSTEM_NOTEBOOKS } from '../../config/notebooksConfig';
import { useAddedRecipes } from '../../hooks/agents/useAddedRecipes';
import { useOwnRecipes } from '../../hooks/agents/useOwnRecipes';
import { useUserGroups, type GroupSummary } from '../../hooks/useGroups';
import { useItemUsage } from '../../hooks/useItemUsage';
import { useNotebookCollections } from '../../hooks/useNotebookCollections';
import { useNoticeStore } from '../../stores/noticeStore';
import { BODY_FONT, borderRadius, colors, spacing, typography } from '../../theme';
import { routeWithParams } from '../../types/routes';
import { Cards, IconBadge, Note, PREVIEW_SHOWN, Section } from '../common/CardSection';
import { EntryCard, EntryCardsSkeleton, EntryLine } from '../common/EntryCard';
import { HoldMenu } from '../common/ItemMenu';
import { type HoldPress } from '../common/itemMenuProps';
import { GroupAvatar } from '../workplace/GroupAvatar';

import { groupColorTone } from './groupColorTone';
import { buildProjectActions } from './projectMenu';
import { useProjectSurface } from './projectSurface';
import { shareProjectInvite } from './shareInvite';
import { useLeaveProject } from './useLeaveProject';

/** The areas of the Projekte tab, each with a page of its own (`/(focused)/projekte/alle`). */
export const PROJEKTE_AREAS = ['Projekte', 'Notebooks', 'Rezepte'] as const;
export type ProjekteArea = (typeof PROJEKTE_AREAS)[number];

interface AreaProps {
  /** Filters by name; with one, everything it finds shows. */
  query: string;
  /** The page of the area: all entries, without a heading. */
  isPage?: boolean;
}

const RECENT_SHOWN = 5;
/** How far back the search looks for notebooks that are not in the list. */
const RECENT_SEARCHED = 10;

interface NotebookEntryData {
  id: string;
  title: string;
  detail: string;
}

const matcher = (query: string) => {
  const needle = query.trim().toLocaleLowerCase('de');
  return (name: string) => name.toLocaleLowerCase('de').includes(needle);
};

/** An area in the tab: its first entries under a heading that opens its page. */
function Area({
  area,
  query,
  isPage,
  hasEntries,
  children,
}: AreaProps & { area: ProjekteArea; hasEntries: boolean; children: ReactNode }) {
  const router = useRouter();
  if (isPage) return <View>{children}</View>;
  return (
    <Section
      title={area}
      onShowAll={
        hasEntries && query.trim() === ''
          ? () => router.push({ pathname: '/(focused)/projekte/alle', params: { bereich: area } })
          : undefined
      }
    >
      {children}
    </Section>
  );
}

/** What was opened last, projects and system notebooks included. */
function useRecentProjekte() {
  const { data: groups } = useUserGroups();
  const { collections } = useNotebookCollections();
  const { data: projectUsage, isLoading } = useItemUsage('project');
  const { data: notebookUsage } = useItemUsage('notebook');
  // Eigene und System-Notebooks: der Chat und der Notebook-Bildschirm verbuchen
  // beide (UUID bzw. Registry-Id).
  const recent = useMemo(
    () =>
      pickRecentEntries(
        (groups ?? []).filter((g) => !g.archived_at),
        [
          ...collections.map((c) => ({ id: c.id, title: c.name, detail: c.description ?? '' })),
          ...MOBILE_SYSTEM_NOTEBOOKS.map((nb) => ({ id: nb.id, title: nb.title, detail: '' })),
        ],
        projectUsage,
        notebookUsage,
        RECENT_SEARCHED
      ),
    [groups, collections, projectUsage, notebookUsage]
  );
  return { recent, isLoading };
}

/** „Zuletzt“: projects and notebooks mixed. Nothing opened yet: no section. */
export function RecentArea() {
  const { recent, isLoading } = useRecentProjekte();
  if (!isLoading && recent.length === 0) return null;
  return (
    <Section title="Zuletzt">
      {isLoading ? (
        <EntryCardsSkeleton />
      ) : (
        <Cards>
          {recent
            .slice(0, RECENT_SHOWN)
            .map((e) =>
              e.kind === 'project' ? (
                <ProjectEntry key={e.key} group={e.item} kind="Projekt" />
              ) : (
                <NotebookEntry key={e.key} notebook={e.item} kind="Notebook" />
              )
            )}
        </Cards>
      )}
    </Section>
  );
}

export function ProjectsArea({ query, isPage }: AreaProps) {
  const surface = useProjectSurface();
  const [showArchived, setShowArchived] = useState(false);
  const { data: groups = [], isPending, error, refetch } = useUserGroups();
  const { data: usage, isLoading: usageLoading } = useItemUsage('project');
  const searching = query.trim() !== '';
  const showsAll = isPage || searching;
  const matches = matcher(query);
  const split = splitArchivedGroups(groups.filter((g) => matches(g.name)));
  const active = sortGroups(split.active, 'recommended', usage ?? {});
  const archived = showsAll ? split.archived : [];

  let body: ReactNode;
  if (isPending || usageLoading) {
    body = <EntryCardsSkeleton />;
  } else if (error) {
    body = (
      <View style={styles.error}>
        {/* Deliberately not the hook's own message: it comes from the shared
            groups client and still says "Gruppen", the old word for this. */}
        <Note>Projekte konnten nicht geladen werden.</Note>
        <Pressable
          onPress={() => void refetch()}
          style={({ pressed }) => [
            styles.retryButton,
            { backgroundColor: surface.control, opacity: pressed ? 0.85 : 1 },
          ]}
          accessibilityRole="button"
        >
          <Text style={styles.retryButtonText}>Erneut versuchen</Text>
        </Pressable>
      </View>
    );
  } else if (groups.length === 0) {
    body = (
      <Note>
        Noch keine Projekte. Lege über das Plus eins an oder tritt einem über einen Einladungslink
        bei.
      </Note>
    );
  } else {
    body = (
      <>
        {active.length > 0 ? (
          <Cards>
            {(showsAll ? active : active.slice(0, PREVIEW_SHOWN)).map((g) => (
              <ProjectEntry key={g.id} group={g} />
            ))}
          </Cards>
        ) : searching ? (
          archived.length === 0 && <Note>Kein Projekt passt zu „{query.trim()}“.</Note>
        ) : (
          <Note>Alle deine Projekte sind archiviert.</Note>
        )}
        {archived.length > 0 && (
          <>
            <Pressable
              onPress={() => setShowArchived((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showArchived || searching }}
              style={styles.footer}
            >
              <Text style={[styles.footerText, { color: surface.muted }]}>
                Archiviert ({archived.length})
              </Text>
              <Ionicons
                name={showArchived || searching ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={surface.muted}
              />
            </Pressable>
            {(showArchived || searching) && (
              <Cards>
                {archived.map((g) => (
                  <ProjectEntry key={g.id} group={g} />
                ))}
              </Cards>
            )}
          </>
        )}
      </>
    );
  }
  return (
    <Area area="Projekte" {...{ query, isPage }} hasEntries={!error && groups.length > 0}>
      {body}
    </Area>
  );
}

export function NotebooksArea({ query, isPage }: AreaProps) {
  const { collections, isLoading } = useNotebookCollections();
  const { data: usage } = useItemUsage('notebook');
  const { recent } = useRecentProjekte();
  const { lvIds } = useUserLandesverbaende();
  // Die Notebooks der eigenen Landesverbände kommen über die Rolle, ohne Merken
  // (wie im Web); nur was diese Instanz anbietet. Zuletzt Genutztes vorn.
  const rows = useMemo(() => {
    const lvNotebooks = new Set<string>(
      LANDESVERBAENDE.filter((lv) => lvIds?.includes(lv.id)).map((lv) => lv.notebookId)
    );
    return sortByUsage(
      [
        ...collections.map((c) => ({ id: c.id, title: c.name, detail: c.description ?? '' })),
        ...MOBILE_SYSTEM_NOTEBOOKS.filter((nb) => lvNotebooks.has(nb.id)).map((nb) => ({
          id: nb.id,
          title: nb.title,
          detail: 'Dein Landesverband',
        })),
      ],
      (row) => row.id,
      usage ?? {}
    );
  }, [collections, lvIds, usage]);

  const searching = query.trim() !== '';
  const matches = matcher(query);
  // The search also finds what „Zuletzt“ shows: system notebooks opened from elsewhere.
  const opened = recent.flatMap((e) => (e.kind === 'notebook' ? [e.item] : []));
  const shown = searching
    ? [...rows, ...opened.filter((nb) => !rows.some((row) => row.id === nb.id))].filter((row) =>
        matches(row.title)
      )
    : isPage
      ? rows
      : rows.slice(0, PREVIEW_SHOWN);
  return (
    <Area area="Notebooks" {...{ query, isPage }} hasEntries={rows.length > 0}>
      {shown.length > 0 ? (
        <Cards>
          {shown.map((nb) => (
            <NotebookEntry key={nb.id} notebook={nb} />
          ))}
        </Cards>
      ) : isLoading ? (
        <EntryCardsSkeleton />
      ) : (
        <Note>
          {searching ? `Kein Notebook passt zu „${query.trim()}“.` : 'Noch keine Notebooks.'}
        </Note>
      )}
    </Area>
  );
}

export function RecipesArea({ query, isPage }: AreaProps) {
  const router = useRouter();
  const own = useOwnRecipes();
  const added = useAddedRecipes();
  // Web's order: own first, then what came from the Marktplatz, each A–Z.
  const recipes = useMemo(() => {
    const byTitle = <T extends { title: string }>(list: T[]) =>
      [...list].sort((a, b) => a.title.localeCompare(b.title, 'de'));
    const toTile = (r: { title: string; mention: string; description?: string | null }) => ({
      title: r.title,
      mention: r.mention,
      meta: r.description || `@${r.mention}`,
    });
    return [
      ...byTitle(own.data ?? []).map((r) => ({ key: `r-${r.id}`, ...toTile(r) })),
      ...byTitle(added.skills).map((s) => ({ key: `s-${s.mention}`, ...toTile(s) })),
      ...byTitle(added.forms).map((r) => ({ key: `p-${r.id}`, ...toTile(r) })),
    ];
  }, [own.data, added.skills, added.forms]);
  const isLoaded = own.isSuccess && (added.loaded || added.failed);

  const searching = query.trim() !== '';
  const matches = matcher(query);
  const found = recipes.filter((r) => matches(r.title));
  const shown = isPage || searching ? found : found.slice(0, PREVIEW_SHOWN);
  return (
    <Area area="Rezepte" {...{ query, isPage }} hasEntries={recipes.length > 0}>
      {shown.length > 0 ? (
        <Cards>
          {shown.map((r) => (
            <EntryItem
              key={r.key}
              title={r.title}
              detail={[r.meta]}
              badge={<IconBadge icon="reader-outline" />}
              onPress={() =>
                router.push({
                  pathname: '/(focused)/grueneratoren/rezept/[mention]',
                  params: { mention: r.mention },
                })
              }
            />
          ))}
        </Cards>
      ) : own.isError ? (
        <Note>Deine Rezepte konnten nicht geladen werden.</Note>
      ) : !isLoaded ? (
        <EntryCardsSkeleton />
      ) : (
        <Note>{searching ? `Kein Rezept passt zu „${query.trim()}“.` : 'Noch keine Rezepte.'}</Note>
      )}
    </Area>
  );
}

/** `kind` stands in for the details where projects and notebooks are mixed. */
function ProjectEntry({ group, kind }: { group: GroupSummary; kind?: string }) {
  const router = useRouter();
  const tone = groupColorTone(group.color, useColorScheme() === 'dark');
  // Web's meta rule: only the exceptions are labelled.
  const meta = group.archived_at ? 'Archiviert' : group.is_system ? 'Für alle' : '';
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
  const leave = useLeaveProject();
  const run = (action: string) => {
    const params = { id: group.id };
    if (action === 'invite') {
      router.push({ pathname: '/(focused)/projekte/[id]/einladen', params });
    } else if (action === 'share') {
      shareProjectInvite(group, (e) => useNoticeStore.getState().show('error', e.message));
    } else if (action === 'edit') {
      router.push({ pathname: '/(focused)/projekte/[id]/bearbeiten', params });
    } else if (action === 'leave') leave.confirm(group.id);
  };
  return (
    <HoldMenu
      heading={group.name}
      actions={buildProjectActions(group, currentUserId)}
      onSelect={run}
    >
      {(press) => (
        <EntryItem
          press={press}
          title={group.name}
          detail={kind ? [kind] : [meta, group.description]}
          badge={
            <GroupAvatar
              groupId={group.id}
              name={group.name}
              avatarUrl={group.avatar_url}
              size={40}
              {...(tone ? { colors: { fill: tone.bg, ink: tone.title } } : {})}
            />
          }
          onPress={() => router.push(`/(focused)/projekte/${group.id}`)}
        />
      )}
    </HoldMenu>
  );
}

function NotebookEntry({ notebook, kind }: { notebook: NotebookEntryData; kind?: string }) {
  const router = useRouter();
  const { id, title, detail } = notebook;
  return (
    <EntryItem
      title={title}
      detail={[kind ?? detail]}
      badge={<IconBadge icon="library-outline" />}
      onPress={() => router.push(routeWithParams('/notebook/[id]', { id, title }))}
    />
  );
}

/** The details of an entry, on one line. */
function EntryItem({
  detail,
  ...card
}: {
  title: string;
  detail: readonly (string | null | undefined)[];
  badge: ReactNode;
  onPress(): void;
  press?: HoldPress;
}) {
  const detailText = detail.filter(Boolean).join(' · ');
  return (
    // Named in full: otherwise the initials in the badge would be read out first.
    <EntryCard {...card} accessibilityLabel={[card.title, detailText].filter(Boolean).join(', ')}>
      {detailText ? <EntryLine lines={1}>{detailText}</EntryLine> : null}
    </EntryCard>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  footerText: { fontFamily: BODY_FONT, fontSize: 14 },
  error: { alignItems: 'flex-start', gap: spacing.small },
  retryButton: {
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.small,
    borderRadius: borderRadius.medium,
  },
  retryButtonText: { ...typography.body, fontWeight: '600', color: colors.white },
});
