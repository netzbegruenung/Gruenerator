import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  groupTaskBoardKey,
  mobileWidgetGroups,
  resolveProjectView,
  useGroupInstructions,
  useSetGroupArchived,
  workplaceItems,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SkeletonBar, SkeletonGroup, SkeletonRows } from '../../../../components/common';
import { StaticUnderHeader, UnderHeader } from '../../../../components/navigation/SubpageScreen';
import { ActivityRows } from '../../../../components/projekte/ActivityRows';
import { CalendarRows } from '../../../../components/projekte/CalendarRows';
import { LinkedProject } from '../../../../components/projekte/LinkedProject';
import {
  PROJECT_AREA_TITLES,
  type ProjectArea,
} from '../../../../components/projekte/projectAreas';
import { ProjectChatComposer } from '../../../../components/projekte/ProjectChatComposer';
import { ProjectAreaRow, ProjectCard } from '../../../../components/projekte/ProjectList';
import { ProjectScreen } from '../../../../components/projekte/ProjectScreen';
import { useProjectSurface } from '../../../../components/projekte/projectSurface';
import { TaskRows } from '../../../../components/projekte/TaskRows';
import { WorkplaceStrip } from '../../../../components/projekte/WorkplaceStrip';
import { useRecordItemUsage } from '../../../../hooks/useItemUsage';
import { useProjectChats } from '../../../../hooks/useProjectChats';
import { useProjectNews } from '../../../../hooks/useProjectNews';
import { useProjectPage } from '../../../../hooks/useProjectPage';
import { useProjectWidgets } from '../../../../hooks/useProjectWidgets';
import { usePullToRefresh } from '../../../../hooks/usePullToRefresh';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { BODY_FONT, colors, spacing } from '../../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../../theme/layout';

const ACTIVITY_SHOWN = 3;

interface AreaRow {
  title: string;
  onPress: () => void;
}

export default function ProjektScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LinkedProject link={id} title="Projekt" skeleton={<OverviewSkeleton />}>
      {(projectId) => <OverviewScreen id={projectId} />}
    </LinkedProject>
  );
}

function OverviewSkeleton() {
  return (
    <View style={styles.loading}>
      <SkeletonGroup>
        <SkeletonBar width="100%" height={48} radius={24} />
      </SkeletonGroup>
      <SkeletonRows count={4} leading={44} />
    </View>
  );
}

/**
 * Ein Projekt in der App: die Widgets der Person in
 * derselben Reihenfolge wie im Web (`anordnen.tsx` ändert sie), unten die Eingabe.
 * Workplace, Aktivität, Aufgaben und Kalender zeigen Inhalt, alles andere ist eine Zeile und öffnet
 * seine Seite (`[bereich].tsx`); Hinzufügen und Anpassen liegen dort.
 */
function OverviewScreen({ id }: { id: string }) {
  // Aus Links und Benachrichtigungen: `beitrag` und `ansicht` öffnen gleich die passende Seite.
  const { beitrag, ansicht, art } = useLocalSearchParams<{
    beitrag?: string;
    ansicht?: string;
    art?: string;
  }>();
  const router = useRouter();
  const surface = useProjectSurface();
  const project = useProjectPage(id);
  const { group, membership } = project;
  // Öffnen zählt als Nutzung für „Zuletzt“ und „Empfohlen“ (Chats im Projekt zählt der Server).
  useRecordItemUsage('project', group?.id ?? null);

  const chats = useProjectChats(id, project.showChats);
  const { data: instructions = '' } = useGroupInstructions(project.isSystem ? null : id);
  const { layout } = useProjectWidgets(project);
  const archive = useSetGroupArchived(project.id);
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
  const notice = useNoticeStore((s) => s.show);
  const news = useProjectNews({
    groupId: project.id,
    isMember: !!membership && !!id,
    lastSeenAt: membership?.last_seen_at ?? null,
    items: project.items,
    currentUserId,
  });

  const boardId = project.taskBoard?.board?.id ?? null;
  const openArea = (bereich: ProjectArea, params: { beitrag?: string } = {}) =>
    router.push({
      pathname: '/(focused)/projekte/[id]/[bereich]',
      params: { id: project.id, bereich, ...params },
    });
  const openWorkplace = (filter?: string) =>
    router.push({
      pathname: '/(focused)/projekte/[id]/workplace',
      params: { id: project.id, ...(filter && { art: filter }) },
    });
  const openBoard = (cardId: string | null = null) => {
    if (!boardId) return;
    const query = cardId ? `?card=${encodeURIComponent(cardId)}` : '';
    router.push({
      pathname: '/(fullscreen)/web-viewer',
      params: {
        path: `/boards/${boardId}${query}`,
        title: 'Aufgaben',
      },
    });
  };
  // Zurück aus dem Board: erledigte Aufgaben sollen nicht stehen bleiben.
  const queryClient = useQueryClient();
  useFocusEffect(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: groupTaskBoardKey(id) });
    }, [queryClient, id])
  );
  const openActivity = (item: GroupFeedItem) => {
    if (item.kind === 'post' && item.share) openArea('austausch', { beitrag: item.share.shareId });
    else project.open(item);
  };

  // Ein Link auf eine Ansicht: ihre Seite kommt auf die Übersicht, „Zurück“ führt dann hierher.
  // Die Angaben werden dabei verbraucht — ist das Projekt schon offen, kommt der nächste
  // Link als neue Parameter in dieselbe Seite.
  const ready = !!group && !project.isPending;
  useEffect(() => {
    if (!ready || (!ansicht && !beitrag)) return;
    const { view, filter } = resolveProjectView(
      { ansicht: ansicht ?? null, art: art ?? null, beitrag: beitrag ?? null },
      { austausch: project.hasAustausch, aufgaben: boardId !== null }
    );
    router.setParams({ ansicht: '', art: '', beitrag: '' });
    if (view === 'workplace') openWorkplace(filter);
    else if (view === 'austausch') openArea('austausch', beitrag ? { beitrag } : {});
    else if (view === 'aufgaben') openBoard();
  });

  const refresh = usePullToRefresh(() =>
    Promise.all([
      project.details.refetch(),
      project.feed.refetch(),
      project.membersQuery.refetch(),
      project.showChats ? chats.refetch() : null,
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
    ])
  );

  if (!group || !membership) {
    return (
      <ProjectScreen title="Projekt">
        <StaticUnderHeader>
          {project.details.isPending ? (
            <OverviewSkeleton />
          ) : (
            <View style={styles.centered}>
              <Ionicons name="alert-circle" size={44} color={colors.semantic.error} />
              <Text style={[styles.errorText, { color: surface.text }]}>
                Projekt konnte nicht geladen werden.
              </Text>
              <Pressable
                onPress={() => void project.details.refetch()}
                accessibilityRole="button"
                style={[styles.retry, { backgroundColor: surface.control }]}
              >
                <Text style={[styles.retryText, { color: surface.onControl }]}>
                  Erneut versuchen
                </Text>
              </Pressable>
            </View>
          )}
        </StaticUnderHeader>
      </ProjectScreen>
    );
  }

  const menu = project.isAdmin
    ? {
        icon: 'settings-outline' as const,
        sfSymbol: 'gearshape' as const,
        label: 'Projekt bearbeiten',
        heading: 'Projekt',
        actions: [{ id: 'edit', title: 'Projekt bearbeiten' }],
        onSelect: () =>
          router.push({
            pathname: '/(focused)/projekte/[id]/bearbeiten',
            params: { id: project.id },
          }),
      }
    : null;

  const area = (bereich: ProjectArea): AreaRow => ({
    title: PROJECT_AREA_TITLES[bereich],
    onPress: () => openArea(bereich),
  });
  const rowsOf = (card: ProjectSidebarCard): AreaRow[] => {
    switch (card) {
      case 'austausch':
        return [area('austausch')];
      case 'projektwissen':
        return [
          ...(project.isSystem ? [] : [area('mitglieder')]),
          // Im System-Projekt gibt es keine Anweisungen; andere sehen sie erst, wenn welche da sind.
          ...(!project.isSystem && (project.isAdmin || instructions.trim())
            ? [area('anweisungen')]
            : []),
          area('kontext'),
          area('rezepte'),
        ];
      case 'chats':
        return [area('chats')];
      case 'wiederkehrend':
        return [area('wiederkehrend')];
      case 'links':
        return [area('links')];
      case 'cloud':
        return [area('cloud')];
      default:
        return [];
    }
  };

  const shown = (card: ProjectSidebarCard) => card !== 'aufgaben' || boardId !== null;
  const groups = mobileWidgetGroups({
    main: layout.main.filter(shown),
    side: layout.side.filter(shown),
  });
  const files = workplaceItems(project.items);

  const renderGroup = (cards: ProjectSidebarCard[]): ReactNode => {
    const first = cards[0]!;
    if (first === 'workplace') {
      return (
        <ProjectCard key={first}>
          <ProjectAreaRow title="Workplace" onPress={() => openWorkplace()} />
          {project.feed.isPending ? (
            <SkeletonRows count={1} leading={44} on="card" style={styles.skeleton} />
          ) : files.length > 0 ? (
            <WorkplaceStrip items={files} onOpen={project.open} />
          ) : (
            <Text style={[styles.empty, { color: surface.muted }]}>
              Noch nichts da. Gemeinsame Dokumente, Bilder und Videos stehen hier.
            </Text>
          )}
        </ProjectCard>
      );
    }
    if (first === 'aktivitaet') {
      return (
        <ProjectCard key={first}>
          <ProjectAreaRow title="Aktivität" onPress={() => openArea('aktivitaet')} />
          {project.feed.isError ? (
            <Text style={[styles.empty, { color: surface.text }]}>
              Inhalte konnten nicht geladen werden. Zum Wiederholen nach unten ziehen.
            </Text>
          ) : project.feed.isPending ? (
            <SkeletonRows count={ACTIVITY_SHOWN} leading={0} on="card" style={styles.skeleton} />
          ) : (
            <ActivityRows
              items={project.items}
              newKeys={news.newKeys}
              limit={ACTIVITY_SHOWN}
              onOpen={openActivity}
            />
          )}
        </ProjectCard>
      );
    }
    if (first === 'aufgaben') {
      return project.taskBoard ? (
        <TaskRows key={first} board={project.taskBoard} onOpen={openBoard} />
      ) : null;
    }
    if (first === 'kalender') {
      return <CalendarRows key={first} groupId={project.id} onOpen={() => openArea('kalender')} />;
    }
    const rows = cards.flatMap(rowsOf);
    return (
      <ProjectCard key={first}>
        {rows.map((row, i) => (
          <ProjectAreaRow key={row.title} {...row} divider={i > 0} />
        ))}
      </ProjectCard>
    );
  };

  return (
    <ProjectScreen title={group.name} menu={menu}>
      <UnderHeader>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            project.showChats ? styles.aboveComposer : styles.bottom,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl {...refresh} />}
        >
          {project.isArchived ? (
            <View style={[styles.archived, { backgroundColor: surface.card }]}>
              <Text style={[styles.archivedText, { color: surface.text }]}>
                Dieses Projekt ist archiviert. Alles bleibt lesbar, Neues geht nicht.
              </Text>
              {project.isAdmin && !project.isSystem ? (
                <Pressable
                  onPress={() =>
                    archive.mutate(false, {
                      onSuccess: () => notice('success', 'Projekt wiederhergestellt.'),
                      onError: (e: Error) => notice('error', e.message),
                    })
                  }
                  disabled={archive.isPending}
                  accessibilityRole="button"
                  style={styles.restore}
                >
                  <Text style={[styles.archivedText, styles.restoreText, { color: surface.icon }]}>
                    Wiederherstellen
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {groups.map(renderGroup)}
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/(focused)/projekte/[id]/anordnen',
                params: { id: project.id },
              })
            }
            accessibilityRole="button"
            style={({ pressed }) => [styles.arrange, pressed && styles.pressed]}
          >
            <Text style={[styles.arrangeText, { color: surface.icon }]}>Anordnen</Text>
          </Pressable>
        </ScrollView>
      </UnderHeader>
      {project.showChats ? (
        <ProjectChatComposer
          groupId={project.id}
          sharedDefault={group.chats_shared_default !== false}
          canShare={project.canAdd}
        />
      ) : null}
    </ProjectScreen>
  );
}

const styles = StyleSheet.create({
  // Lesebreite auf dem Tablet; ein Handy ist ohnehin schmaler.
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.xsmall,
    paddingHorizontal: 16,
    gap: 16,
  },
  aboveComposer: { paddingBottom: 140 },
  bottom: { paddingBottom: 48 },
  archived: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 14 },
  archivedText: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 21 },
  restore: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  restoreText: { fontWeight: '600' },
  arrange: {
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
  },
  arrangeText: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.6 },
  empty: { fontFamily: BODY_FONT, fontSize: 15, paddingHorizontal: 20, paddingBottom: 20 },
  skeleton: { paddingHorizontal: 20, paddingBottom: 16 },
  loading: { padding: spacing.medium, gap: 14 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.small,
    padding: spacing.large,
  },
  errorText: { fontFamily: BODY_FONT, fontSize: 16, textAlign: 'center' },
  retry: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.large,
    borderRadius: 24,
  },
  retryText: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '700' },
});
