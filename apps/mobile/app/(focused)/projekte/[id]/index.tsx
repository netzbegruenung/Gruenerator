import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  buildGroupInviteUrl,
  resolveProjectView,
  useGroupInstructions,
  useUploadGroupAvatar,
  workplaceItems,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SkeletonBar, SkeletonGroup, SkeletonRows } from '../../../../components/common';
import { ActivityRows } from '../../../../components/projekte/ActivityRows';
import {
  PROJECT_AREA_TITLES,
  type ProjectArea,
} from '../../../../components/projekte/projectAreas';
import { ProjectChatComposer } from '../../../../components/projekte/ProjectChatComposer';
import { ProjectAreaRow, ProjectSectionTitle } from '../../../../components/projekte/ProjectList';
import { ProjectPeopleRow } from '../../../../components/projekte/ProjectPeopleRow';
import { ProjectScreen } from '../../../../components/projekte/ProjectScreen';
import { useProjectSurface } from '../../../../components/projekte/projectSurface';
import { projectWidgetGroups } from '../../../../components/projekte/projectWidgets';
import { canShareInviteLink } from '../../../../components/projekte/settingsRules';
import { WorkplaceStrip } from '../../../../components/projekte/WorkplaceStrip';
import { useRecordItemUsage } from '../../../../hooks/useItemUsage';
import { useProjectChats } from '../../../../hooks/useProjectChats';
import { useProjectNews } from '../../../../hooks/useProjectNews';
import { useProjectPage } from '../../../../hooks/useProjectPage';
import { usePullToRefresh } from '../../../../hooks/usePullToRefresh';
import { useScheduledTasksEnabled } from '../../../../hooks/useScheduledTasksEnabled';
import { pickImageFromLibrary } from '../../../../services/documentPicker';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { BODY_FONT, colors, spacing } from '../../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../../theme/layout';

const ACTIVITY_SHOWN = 3;

interface AreaRow {
  icon: IoniconsIconName;
  title: string;
  value: string | null;
  onPress: () => void;
}

/**
 * Ein Projekt in der App: oben wer dabei ist, dann die Widgets der Person in
 * derselben Reihenfolge wie im Web (angepasst wird nur dort), unten die Eingabe.
 * Workplace und Aktivität zeigen Inhalt, alles andere ist eine Zeile und öffnet
 * seine Seite (`[bereich].tsx`); Hinzufügen und Anpassen liegen dort.
 */
export default function ProjektScreen() {
  // Aus Links und Benachrichtigungen: `beitrag` und `ansicht` öffnen gleich die passende Seite.
  const { id, beitrag, ansicht, art } = useLocalSearchParams<{
    id: string;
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
  const hasRecurring = useScheduledTasksEnabled();
  const upload = useUploadGroupAvatar(project.id);
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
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
  const openBoard = () => {
    if (!boardId) return;
    router.push({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: `/boards/${boardId}`, title: 'Aufgaben' },
    });
  };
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
    ])
  );

  if (!group || !membership) {
    return (
      <ProjectScreen title="Projekt">
        {project.details.isPending ? (
          <View style={styles.loading}>
            <SkeletonGroup>
              <SkeletonBar width="100%" height={48} radius={24} />
            </SkeletonGroup>
            <SkeletonRows count={4} leading={44} />
          </View>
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
              <Text style={[styles.retryText, { color: surface.onControl }]}>Erneut versuchen</Text>
            </Pressable>
          </View>
        )}
      </ProjectScreen>
    );
  }

  const notice = useNoticeStore.getState().show;
  const changePicture = async () => {
    const picked = await pickImageFromLibrary();
    if (!picked) return;
    const form = new FormData();
    // React Native nimmt statt eines Blobs die Datei-Beschreibung.
    form.append('avatar', {
      uri: picked.uri,
      name: picked.name,
      type: picked.mimeType,
    } as unknown as Blob);
    upload.mutate(form, {
      onSuccess: () => notice('success', 'Bild geändert.'),
      onError: (e: Error) => notice('error', e.message || 'Bild konnte nicht geändert werden.'),
    });
  };
  const copyInviteLink = async () => {
    if (!group.join_token) return;
    await Clipboard.setStringAsync(buildGroupInviteUrl(group.join_token));
    notice('success', 'Einladungslink kopiert.');
  };

  const menu = {
    icon: 'ellipsis-vertical' as const,
    sfSymbol: 'ellipsis' as const,
    label: 'Projektmenü',
    heading: [group.name, group.description].filter(Boolean).join('\n'),
    actions: [
      ...(project.isAdmin
        ? [
            { id: 'edit', title: 'Bearbeiten' },
            { id: 'picture', title: 'Bild ändern' },
          ]
        : []),
      { id: 'settings', title: 'Einstellungen' },
    ],
    onSelect: (action: string) => {
      if (action === 'picture') void changePicture();
      else {
        router.push({
          pathname:
            action === 'edit'
              ? '/(focused)/projekte/[id]/bearbeiten'
              : '/(focused)/projekte/[id]/info',
          params: { id: project.id },
        });
      }
    },
  };

  const count = (n: number) => (n > 0 ? String(n) : null);
  const area = (bereich: ProjectArea, icon: IoniconsIconName, value: string | null): AreaRow => ({
    icon,
    title: PROJECT_AREA_TITLES[bereich],
    value,
    onPress: () => openArea(bereich),
  });
  const rowsOf = (card: ProjectSidebarCard): AreaRow[] => {
    switch (card) {
      case 'austausch':
        return [area('austausch', 'chatbox-ellipses-outline', null)];
      case 'projektwissen':
        return [
          // Im System-Projekt gibt es keine Anweisungen; andere sehen sie erst, wenn welche da sind.
          ...(!project.isSystem && (project.isAdmin || instructions.trim())
            ? [area('anweisungen', 'options-outline', null)]
            : []),
          area('kontext', 'documents-outline', count(project.context.length)),
          area('rezepte', 'reader-outline', count(project.recipes.length)),
        ];
      case 'gedaechtnis':
        return [area('gedaechtnis', 'bulb-outline', 'Nur für dich')];
      case 'aufgaben': {
        const open = project.taskBoard?.openCount ?? 0;
        return [
          {
            icon: 'checkbox-outline',
            title: 'Aufgaben',
            value: open > 0 ? `${open} offen` : 'Nichts offen',
            onPress: openBoard,
          },
        ];
      }
      case 'chats':
        return [area('chats', 'chatbubbles-outline', count(chats.data?.length ?? 0))];
      case 'wiederkehrend':
        return [area('wiederkehrend', 'repeat-outline', null)];
      case 'links':
        return [area('links', 'link-outline', count(group.links?.length ?? 0))];
      case 'cloud':
        return [area('cloud', 'cloud-outline', null)];
      case 'mitglieder':
        return [area('mitglieder', 'people-outline', count(project.members.length))];
      default:
        return [];
    }
  };

  const groups = projectWidgetGroups(
    {
      isSystem: project.isSystem,
      isTeam: !project.isSystem && project.hasOthers,
      // Ein Board verknüpft man im Web; ohne Board gibt es hier keine Zeile.
      hasTasks: boardId !== null,
      hasChats: project.showChats,
      hasLinks: (group.links?.length ?? 0) > 0,
      hasAustausch: project.hasAustausch,
      hasRecurring,
    },
    {
      order: membership.widget_order ?? null,
      hidden: membership.hidden_sidebar_cards ?? null,
      main: membership.main_widgets ?? null,
    },
    group.default_widget_layout ?? null
  );
  const files = workplaceItems(project.items);

  const renderGroup = (cards: ProjectSidebarCard[]): ReactNode => {
    const first = cards[0]!;
    if (first === 'workplace') {
      return (
        <View key={first}>
          <ProjectSectionTitle title="Workplace" onPress={() => openWorkplace()} />
          {project.feed.isPending ? (
            <SkeletonRows count={1} leading={44} />
          ) : files.length > 0 ? (
            <WorkplaceStrip items={files} onOpen={project.open} />
          ) : (
            <Text style={[styles.empty, { color: surface.muted }]}>
              Noch nichts da. Gemeinsame Dokumente, Bilder und Videos stehen hier.
            </Text>
          )}
        </View>
      );
    }
    if (first === 'aktivitaet') {
      return (
        <View key={first}>
          <ProjectSectionTitle title="Aktivität" onPress={() => openArea('aktivitaet')} />
          {project.feed.isError ? (
            <Text style={[styles.empty, { color: surface.text }]}>
              Inhalte konnten nicht geladen werden. Zum Wiederholen nach unten ziehen.
            </Text>
          ) : project.feed.isPending ? (
            <SkeletonRows count={ACTIVITY_SHOWN} leading={0} />
          ) : (
            <ActivityRows
              items={project.items}
              newKeys={news.newKeys}
              limit={ACTIVITY_SHOWN}
              onOpen={openActivity}
            />
          )}
        </View>
      );
    }
    const rows = cards.flatMap(rowsOf);
    return (
      <View key={first} style={styles.rows}>
        {rows.map((row, i) => (
          <ProjectAreaRow key={row.title} {...row} index={i} count={rows.length} />
        ))}
      </View>
    );
  };

  return (
    <ProjectScreen title={group.name} menu={menu}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[
          styles.content,
          project.showChats ? styles.aboveComposer : styles.bottom,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...refresh} />}
      >
        {!project.isSystem && project.members.length > 0 ? (
          <ProjectPeopleRow
            members={project.members}
            onShowMembers={() => openArea('mitglieder')}
            invite={
              canShareInviteLink(group, project.isAdmin)
                ? {
                    onMail: () =>
                      router.push({
                        pathname: '/(focused)/projekte/[id]/einladen',
                        params: { id: project.id },
                      }),
                    onCopyLink: () => void copyInviteLink(),
                  }
                : null
            }
          />
        ) : null}
        {groups.map(renderGroup)}
      </ScrollView>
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
    gap: 20,
  },
  aboveComposer: { paddingBottom: 140 },
  bottom: { paddingBottom: 48 },
  rows: { marginHorizontal: 16 },
  empty: { fontFamily: BODY_FONT, fontSize: 15, paddingHorizontal: 20 },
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
