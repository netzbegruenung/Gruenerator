import {
  austauschItems,
  canShareIntoGroup,
  canStartProjectChat,
  resolveProjectTab,
  summaryPrompt,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, View, Text, StyleSheet, Pressable, RefreshControl } from 'react-native';
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller';

import { MenuActionSheet } from '../../../../components/chat/MenuActionSheet';
import { SkeletonBar, SkeletonGroup, SkeletonRows } from '../../../../components/common';
import { NeutralBackdrop } from '../../../../components/common/NeutralBackdrop';
import { ScreenScaffold } from '../../../../components/navigation/ScreenScaffold';
import { buildAddActions } from '../../../../components/projekte/addMenu';
import { GroupCommentsSheet } from '../../../../components/projekte/GroupCommentsSheet';
import {
  fileItems,
  notebookItems,
  recipeItems,
} from '../../../../components/projekte/knowledgeMenu';
import { canWritePost } from '../../../../components/projekte/postRules';
import { ProjectChatComposer } from '../../../../components/projekte/ProjectChatComposer';
import {
  projectChatRoute,
  resetForProjectChat,
} from '../../../../components/projekte/projectChatStart';
import { ProjectCloudSourcesCard } from '../../../../components/projekte/ProjectCloudSourcesCard';
import { ProjectInstructionsCard } from '../../../../components/projekte/ProjectInstructionsCard';
import { ProjectKnowledgeList } from '../../../../components/projekte/ProjectKnowledgeList';
import { ProjectLinks } from '../../../../components/projekte/ProjectLinks';
import { ProjectMembersPreview } from '../../../../components/projekte/ProjectMembersPreview';
import { ProjectNewCard } from '../../../../components/projekte/ProjectNewCard';
import { ProjectRecipesCard } from '../../../../components/projekte/ProjectRecipesCard';
import { ProjectTabBar } from '../../../../components/projekte/ProjectTabBar';
import { appProjectViews, type AppProjectTab } from '../../../../components/projekte/projectTabs';
import { ProjectTasksCard } from '../../../../components/projekte/ProjectTasksCard';
import { useProjekteTone } from '../../../../components/projekte/projekteTone';
import { AustauschTab } from '../../../../components/projekte/tabs/AustauschTab';
import { ChatsTab } from '../../../../components/projekte/tabs/ChatsTab';
import { ContentsTab } from '../../../../components/projekte/tabs/ContentsTab';
import { openGroupFeedItem, useBearerToken, useGroupFeed } from '../../../../hooks/useGroupContent';
import { useGroupDetails, useGroupMembers } from '../../../../hooks/useGroups';
import { useHiddenMemberIds } from '../../../../hooks/useHiddenMembers';
import { useRecordItemUsage } from '../../../../hooks/useItemUsage';
import { useProjectAddActions } from '../../../../hooks/useProjectAddActions';
import { useProjectChats } from '../../../../hooks/useProjectChats';
import { useProjectNews } from '../../../../hooks/useProjectNews';
import { useShareItemActions } from '../../../../hooks/useShareItemActions';
import { useTheme } from '../../../../hooks/useTheme';
import { colors, spacing, typography, borderRadius, BODY_FONT } from '../../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../../theme/layout';
import { filterHiddenFeed } from '../../../../utils/hiddenMembers';
import { goBackOr } from '../../../../utils/navigation';

/**
 * Ein Projekt als Reiter (wie im Web): Übersicht, Chats (nur auf Wunsch der
 * Person), Austausch, Office und Studio — es erscheinen nur Reiter mit Inhalt
 * (`appProjectViews`). Welcher offen ist, bestimmen `?ansicht=`, ein Link auf
 * einen Beitrag (`?beitrag=`, öffnet den Austausch), der Startreiter der Person
 * und zuletzt die Übersicht (`resolveProjectTab`). Diese Hülle hält Abfragen,
 * Kopf, Reiterleiste und die Sheets; jeder Reiter scrollt für sich. Der
 * Austausch ist `AustauschTab`, die Chats `ChatsTab`. Übersicht, Office und
 * Studio zeigen vorerst noch den gemeinsamen Karten-Block (Anweisungen,
 * Wiederkehrend, Rezepte, Notebooks, Dateien, Links, Mitglieder); eigene Reiter folgen. Über
 * „+“ im Kopf legt man Inhalte hinein, über „+“ im Austausch schreibt man einen
 * Beitrag. Die Karte „Neu seit …“ (Übersicht) und die Punkte an den Reitern kommen
 * aus `useProjectNews`; der Lesestand wird erst beim Verlassen der Hülle gesetzt. Wer geteilt hat (oder Admin ist), ändert über „…“ bzw. langes Drücken
 * die Rolle, die Notiz oder die Freigabe; Admins heften an. Die übrige
 * Verwaltung bleibt dem Web.
 */
export default function ProjektDetailScreen() {
  // `beitrag`: aus einer Benachrichtigung — zu diesem Beitrag scrollen. `ansicht`: Reiter.
  const { id, beitrag, ansicht } = useLocalSearchParams<{
    id: string;
    beitrag?: string;
    ansicht?: string;
  }>();
  const router = useRouter();
  const theme = useTheme();
  const tone = useProjekteTone();

  const detailsQuery = useGroupDetails(id);
  // Öffnen zählt als Nutzung für „Zuletzt“ und „Empfohlen“ (Chats im Projekt zählt der Server).
  useRecordItemUsage('project', detailsQuery.data?.group.id ?? null);
  const feedQuery = useGroupFeed(id);
  const membersQuery = useGroupMembers(id);
  const token = useBearerToken();
  const group = detailsQuery.data?.group;
  const isSystem = group?.is_system === true;
  // Ein Projekt ist allein oder mit anderen nutzbar, unabhängig vom gespeicherten
  // `group_type`: Austausch und „Für das Team“ erscheinen erst, wenn jemand dabei ist.
  const hasOthers = isSystem || (membersQuery.data?.length ?? 0) > 1;
  const isTeam = !!group && !isSystem;
  // Wie im Web: ins System-Projekt teilen nur Instanz-Admins.
  const isAdmin = !!detailsQuery.data?.membership.isAdmin;
  const canAdd =
    !!group &&
    canShareIntoGroup({
      is_system: group.is_system,
      isAdmin,
      archived_at: group.archived_at ?? null,
      share_policy: group.share_policy,
    });
  const shareActions = useShareItemActions(id ?? null, isAdmin, hasOthers);
  const addActions = useProjectAddActions(id ?? null);
  const canPost = !!group && canWritePost(group, isAdmin);
  const addMenu = useMemo(() => buildAddActions(canPost), [canPost]);
  const writePost = () =>
    router.push({ pathname: '/(focused)/projekte/[id]/beitrag', params: { id: id ?? '' } });

  // Einträge aus Notebooks und Dateien, die jemand aus der Liste in den Austausch geholt hat.
  const [discussed, setDiscussed] = useState<ReadonlySet<string>>(new Set());
  const [focusShareId, setFocusShareId] = useState<string | null>(beitrag ?? null);
  const [addOpen, setAddOpen] = useState(false);
  const [commentsFor, setCommentsFor] = useState<GroupFeedItem | null>(null);
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);

  const hiddenIds = useHiddenMemberIds();
  const items = useMemo(
    () => filterHiddenFeed(feedQuery.data ?? [], hiddenIds),
    [feedQuery.data, hiddenIds]
  );
  const austausch = useMemo(
    () => austauschItems(items, discussed, focusShareId),
    [items, discussed, focusShareId]
  );
  const files = useMemo(() => fileItems(items), [items]);
  const notebooks = useMemo(() => notebookItems(items), [items]);
  const recipes = useMemo(() => recipeItems(items), [items]);
  const members = membersQuery.data ?? [];
  const showChats = !!group && canStartProjectChat(group);
  const chatsQuery = useProjectChats(id, showChats);

  const views = useMemo(
    () =>
      group
        ? appProjectViews({
            group,
            hasOthers,
            showChatsTab: detailsQuery.data?.membership.show_chats_tab === true,
            items,
          })
        : [],
    [group, hasOthers, detailsQuery.data?.membership.show_chats_tab, items]
  );
  // Der Reiter wird gesetzt, sobald alles da ist; verschwindet er später, geht es zurück auf die Übersicht.
  const ready = !!group && !feedQuery.isPending && !membersQuery.isPending;
  const [chosenTab, setChosenTab] = useState<AppProjectTab | null>(null);
  const startTab = resolveProjectTab(
    ansicht ?? null,
    !!beitrag,
    detailsQuery.data?.membership.start_view,
    views
  ) as AppProjectTab;
  // Einmal festhalten (State im Render setzen statt im Effect): spätere Änderungen schalten den Reiter nicht um.
  if (ready && chosenTab === null) setChosenTab(startTab);
  const tab: AppProjectTab =
    chosenTab === null ? startTab : views.includes(chosenTab) ? chosenTab : 'uebersicht';

  // „Neu seit …“: der Lesestand wird beim Verlassen dieser Hülle gesetzt, nicht beim Wechsel in einen Unterbildschirm.
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
  const projectNews = useProjectNews({
    groupId: id ?? '',
    isMember: !!detailsQuery.data && !!id,
    lastSeenAt: detailsQuery.data?.membership.last_seen_at ?? null,
    items,
    currentUserId,
    activeTab: tab,
  });
  const summarizeNews = () => {
    if (!group || !id) return;
    resetForProjectChat();
    router.push(
      projectChatRoute({
        groupId: id,
        text: summaryPrompt(group.name, projectNews.label, projectNews.news.latest),
        teamShared: false,
      })
    );
  };

  const onDiscuss = !views.includes('austausch')
    ? null
    : (item: GroupFeedItem) => {
        const shareId = item.share?.shareId;
        if (!shareId) return;
        setDiscussed((prev) => new Set(prev).add(shareId));
        setFocusShareId(shareId);
        // Der Beitrag steht im Austausch; dorthin geht es mit.
        setChosenTab('austausch');
      };
  const open = useCallback((item: GroupFeedItem) => openGroupFeedItem(router, item), [router]);

  const scaffold = (children: ReactNode): ReactNode => (
    <ScreenScaffold
      backdrop={<NeutralBackdrop />}
      title={group?.name ?? 'Projekt'}
      onBack={() => goBackOr('/(focused)/projekte')}
      headerRight={
        <View style={styles.headerActions}>
          {canAdd ? (
            <Pressable
              onPress={() => setAddOpen(true)}
              disabled={addActions.busy}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Inhalte hinzufügen"
              style={[styles.headerButton, { backgroundColor: theme.card }]}
            >
              {addActions.busy ? (
                <ActivityIndicator size="small" color={theme.text} />
              ) : (
                <Ionicons name="add" size={22} color={theme.text} />
              )}
            </Pressable>
          ) : null}
          <Pressable
            onPress={() =>
              router.push({ pathname: '/(focused)/projekte/[id]/info', params: { id: id ?? '' } })
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Projekt-Info anzeigen"
            style={[styles.headerButton, { backgroundColor: theme.card }]}
          >
            <Ionicons name="people-outline" size={20} color={theme.text} />
          </Pressable>
        </View>
      }
    >
      {children}
    </ScreenScaffold>
  );

  if (detailsQuery.isPending) {
    return scaffold(
      <View style={styles.scrollContent}>
        <SkeletonGroup style={styles.skeletonHead}>
          <SkeletonBar width="100%" height={40} radius={12} />
        </SkeletonGroup>
        <SkeletonRows count={4} leading={44} />
      </View>
    );
  }

  if (detailsQuery.error || !group) {
    return scaffold(
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={44} color={colors.semantic.error} />
        {/* The shared hook's message says "Gruppe"; this screen says "Projekt". */}
        <Text style={[styles.centeredText, { color: colors.semantic.error }]}>
          Projekt konnte nicht geladen werden.
        </Text>
        <Pressable
          onPress={() => void detailsQuery.refetch()}
          style={({ pressed }) => [
            styles.retryButton,
            { backgroundColor: tone.accent, opacity: pressed ? 0.85 : 1 },
          ]}
          accessibilityRole="button"
        >
          <Text style={styles.retryButtonText}>Erneut versuchen</Text>
        </Pressable>
      </View>
    );
  }

  const refreshControl = (
    <RefreshControl
      refreshing={feedQuery.isRefetching}
      onRefresh={() => {
        void detailsQuery.refetch();
        void feedQuery.refetch();
        void membersQuery.refetch();
        if (showChats) void chatsQuery.refetch();
      }}
    />
  );

  // Vorerst für die Übersicht; sie bekommt ihre eigenen Inhalte (Task 6).
  const cardBlock = (
    <View style={styles.padded}>
      {!isSystem && id ? <ProjectInstructionsCard groupId={id} /> : null}
      {!isSystem && id ? <ProjectTasksCard groupId={id} archived={!!group.archived_at} /> : null}
      {feedQuery.isPending ? (
        <SkeletonRows count={3} leading={44} />
      ) : feedQuery.isError ? (
        <Pressable onPress={() => void feedQuery.refetch()} accessibilityRole="button">
          <Text style={[styles.emptyLine, { color: colors.semantic.error }]}>
            Inhalte konnten nicht geladen werden. Tippen zum Wiederholen.
          </Text>
        </Pressable>
      ) : (
        <>
          {/* Im System-Projekt nur, wenn es etwas zu zeigen oder anzulegen gibt (wie im Web). */}
          {id && (!isSystem || canAdd || recipes.length > 0) ? (
            <ProjectRecipesCard
              groupId={id}
              items={recipes}
              canAdd={canAdd}
              landesverband={group.landesverband ?? null}
              onOpen={open}
              shareActions={shareActions}
              onDiscuss={onDiscuss}
            />
          ) : null}
          {notebooks.length > 0 || (canAdd && !isSystem) ? (
            <ProjectKnowledgeList
              title="Notebooks"
              searchLabel="In Notebooks suchen"
              emptyText="Noch kein Notebook. Füge über „+“ › „Vorhandenes hinzufügen“ eins hinzu, dann können Chats in diesem Projekt darin suchen."
              items={notebooks}
              onOpen={open}
              shareActions={shareActions}
              onDiscuss={onDiscuss}
            />
          ) : null}
          <ProjectKnowledgeList
            items={files}
            onOpen={open}
            shareActions={shareActions}
            onDiscuss={onDiscuss}
          />
        </>
      )}
      {!isSystem && id ? (
        <ProjectCloudSourcesCard groupId={id} isAdmin={isAdmin} archived={!!group.archived_at} />
      ) : null}
      <ProjectLinks links={group.links ?? []} />
      {isTeam ? (
        <ProjectMembersPreview
          members={members}
          onShowAll={() =>
            router.push({
              pathname: '/(focused)/projekte/[id]/info',
              params: { id: id ?? '' },
            })
          }
        />
      ) : null}
    </View>
  );

  let tabContent: ReactNode;
  if (tab === 'austausch') {
    tabContent = (
      <AustauschTab
        groupId={id ?? ''}
        token={token}
        items={austausch}
        isPending={feedQuery.isPending}
        isError={feedQuery.isError}
        canShare={canAdd}
        canPost={canPost}
        focusShareId={focusShareId}
        scrollRef={scrollRef}
        shareActions={shareActions}
        onWritePost={writePost}
        onOpen={open}
        onShowComments={setCommentsFor}
      />
    );
  } else if (tab === 'chats') {
    tabContent = id ? <ChatsTab groupId={id} /> : null;
  } else if (tab === 'office' || tab === 'studio') {
    tabContent = feedQuery.isPending ? (
      <View style={styles.padded}>
        <SkeletonRows count={3} leading={44} />
      </View>
    ) : (
      <ContentsTab
        area={tab}
        items={items}
        onOpen={open}
        shareActions={shareActions}
        onDiscuss={onDiscuss}
      />
    );
  } else {
    tabContent = (
      <>
        {tab === 'uebersicht' && showChats && id ? (
          <View style={styles.padded}>
            <ProjectChatComposer
              groupId={id}
              groupName={group.name}
              sharedDefault={group.chats_shared_default}
              canShare={canAdd}
            />
          </View>
        ) : null}
        {tab === 'uebersicht' && !projectNews.allRead ? (
          <View style={styles.padded}>
            <ProjectNewCard
              label={projectNews.label}
              news={projectNews.news}
              onOpenTab={(target) => {
                if (views.includes(target)) setChosenTab(target);
              }}
              onMarkAllRead={projectNews.markAllRead}
              onSummarize={projectNews.news.latest.length >= 2 ? summarizeNews : null}
            />
          </View>
        ) : null}
        {cardBlock}
      </>
    );
  }

  return scaffold(
    <>
      {ready ? (
        <View style={styles.tabBar}>
          <ProjectTabBar
            tabs={views}
            active={tab}
            onSelect={setChosenTab}
            dots={projectNews.dots}
          />
        </View>
      ) : null}
      <KeyboardAwareScrollView
        // Eigener Scroll je Reiter: der Stand eines Reiters kommt nicht in den nächsten.
        key={tab}
        ref={scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.column, styles.scrollContent]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
      >
        {tabContent}
      </KeyboardAwareScrollView>

      <MenuActionSheet
        visible={addOpen}
        theme={theme}
        heading="Zum Projekt hinzufügen"
        actions={addMenu}
        onSelect={addActions.run}
        onClose={() => setAddOpen(false)}
      />
      {id ? (
        <GroupCommentsSheet
          groupId={id}
          item={commentsFor}
          isAdmin={isAdmin}
          isSystem={isSystem}
          onClose={() => setCommentsFor(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Reading measure on a tablet; a phone is narrower than the cap anyway.
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  scrollContent: { paddingBottom: spacing.xxlarge * 2, gap: 14 },
  padded: { paddingHorizontal: spacing.medium, gap: 14 },
  tabBar: { paddingTop: spacing.xsmall, paddingBottom: spacing.small },
  skeletonHead: { paddingHorizontal: spacing.medium, paddingTop: spacing.medium },
  headerActions: { flexDirection: 'row', gap: spacing.xsmall },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyLine: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    textAlign: 'center',
    paddingHorizontal: spacing.large,
    paddingTop: spacing.large,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.large,
  },
  centeredText: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  retryButton: {
    marginTop: spacing.small,
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.small,
    borderRadius: borderRadius.medium,
  },
  retryButtonText: { ...typography.body, fontWeight: '600', color: colors.white },
});
