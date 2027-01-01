import {
  ThreadListPrimitive,
  ThreadListItemPrimitive,
  ThreadListItemByIndexProvider,
  useAui,
  useAuiState,
} from '@assistant-ui/react-native';
import {
  buildRecentEntries,
  getDefaultAgent,
  getNotebookCollectionIds,
  getThreadAgentId,
  getThreadType,
  subscribeThreadTags,
  threadHasSharepic,
  useRecentsFilterStore,
  type RecentEntry,
} from '@gruenerator/chat';
import { type RecentItem } from '@gruenerator/contracts';
import {
  RECENT_KIND_LABELS,
  RECENTS_FILTERS,
  RECENTS_QUERY_KEY,
  useRecents,
} from '@gruenerator/shared/hooks';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigationContainerRef, useRouter, type Href } from 'expo-router';
import {
  type ReactElement,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrawerStore } from '../../hooks/useDrawerStore';
import { useStudioTools } from '../../hooks/useStudioTools';
import { useTheme } from '../../hooks/useTheme';
import { useToolTiles } from '../../hooks/useToolTiles';
import { useDrawerRecentsStore } from '../../stores/drawerRecentsStore';
import { useToolFavoritesStore } from '../../stores/toolFavoritesStore';
import { colors, spacing, borderRadius, BODY_FONT, chatType } from '../../theme';
import { DRAWER_MESH } from '../../theme/chatBackgrounds';
import { route, routeWithParams, type AppRoute } from '../../types/routes';
import { goHome } from '../../utils/navigation';
import { recentRoute } from '../../utils/recentRoute';
import { drawerOpenMode, threadRoute, type CurrentRoute } from '../../utils/threadRoute';
import { GlassSurface } from '../common/GlassSurface';
import { MeshSurface } from '../common/MeshSurface';
import { MenuIcon } from '../icons/WebMirrorIcons';
import { openSettings } from '../settings/openSettings';
import { isLinkTool, type ToolDef } from '../tools/toolsConfig';

import { DRAWER_ICON, DrawerNavRow, ROW_HEIGHT } from './DrawerNavRow';
import { FriendsSection, type FriendTarget } from './FriendsSection';
import { asThreadMenuId, buildThreadMenuActions } from './menuActions';
import { MenuActionSheet } from './MenuActionSheet';
import { RecentKindIcon, RecentRow } from './RecentRow';
import { RecentsHeader } from './RecentsHeader';
import { ThreadRenameSheet } from './ThreadRenameSheet';
import { ThreadShareSheet } from './ThreadShareSheet';

import type { Theme } from '../../theme/colors';

interface Props {
  theme?: Theme;
}

/**
 * Opens a conversation from the drawer the way `drawerOpenMode` decides —
 * replace one chat with another, leave an already-open one alone, else push.
 */
function openConversation(
  router: ReturnType<typeof useRouter>,
  current: CurrentRoute,
  target: { href: Href; threadId: string; withAnchor: boolean }
): void {
  const mode = drawerOpenMode(current, target);
  if (mode === 'replace') router.replace(target.href);
  else if (mode === 'push') router.push(target.href, { withAnchor: target.withAnchor });
}

// The body must read `aui` from *inside* ThreadListItemByIndexProvider so that
// `aui.threadListItem` resolves to this row's thread. Calling useAui() above the
// provider (as the outer ThreadItem does) yields the ambient "new" thread instead —
// no remoteId — which silently breaks tap-to-open and delete.
const ThreadItemBody = memo(function ThreadItemBody({
  theme,
  archived,
  onSelect,
  onOpenSheet,
  isActive,
}: {
  theme: Theme;
  archived: boolean;
  onSelect: () => void;
  /** Only the two entries that need a surface of their own. */
  onOpenSheet: (kind: ThreadSheet) => void;
  isActive: boolean;
}) {
  const aui = useAui();
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();

  const remoteId = useAuiState((s) => s.threadListItem.remoteId) ?? '';
  const hasSharepic = useSyncExternalStore(subscribeThreadTags, () => threadHasSharepic(remoteId));

  const title = useAuiState((s) => s.threadListItem.title) || 'Neue Unterhaltung';

  const [actionsOpen, setActionsOpen] = useState(false);

  // Archiving and deleting run right here rather than travelling up to a host:
  // this component already sits inside the row's `ThreadListItemByIndexProvider`,
  // so `aui.threadListItem` is the right thread. Only renaming and sharing
  // need a surface, and those are what `onOpenSheet` is for.
  const handleMenuAction = useCallback(
    (event: string) => {
      const id = asThreadMenuId(event);
      if (id === 'rename' || id === 'share') {
        onOpenSheet(id);
        return;
      }
      if (id === 'archive') aui.threadListItem.archive();
      else if (id === 'unarchive') aui.threadListItem.unarchive();
      else if (id === 'delete') {
        const { title } = aui.threadListItem.getState();
        Alert.alert('Unterhaltung löschen', `"${title || 'Neue Unterhaltung'}" wirklich löschen?`, [
          { text: 'Abbrechen', style: 'cancel' },
          { text: 'Löschen', style: 'destructive', onPress: () => aui.threadListItem.delete() },
        ]);
      }
    },
    [aui, onOpenSheet]
  );

  const handlePress = useCallback(() => {
    const { remoteId } = aui.threadListItem.getState();
    // Push first, THEN close the drawer: the conversation mounts behind the open
    // drawer, so closing it reveals the conversation directly instead of briefly
    // flashing the screen underneath (looks like a double navigation otherwise).
    if (remoteId) {
      const agentId = getThreadAgentId(remoteId);
      const { href, withAnchor } = threadRoute({
        id: remoteId,
        threadType: getThreadType(remoteId),
        notebookCollectionIds: getNotebookCollectionIds(remoteId),
        agentId: agentId !== getDefaultAgent() ? agentId : null,
      });
      openConversation(router, navigationRef.getCurrentRoute(), {
        href,
        threadId: remoteId,
        withAnchor,
      });
    }
    onSelect();
  }, [aui, onSelect, router, navigationRef]);

  return (
    <ThreadListItemPrimitive.Root style={styles.itemRoot}>
      {/* Hold the row to act on it — there is no three-dot button beside the
          title. The menu is our own sheet, not `MenuView`: wrapped around a row,
          the native menu rendered to NOTHING on the device, so every
          conversation disappeared from the list with no error in either log. The
          entries still come from `buildThreadMenuActions`, so the assistant
          menus and this one cannot drift apart. */}
      <Pressable
        onPress={handlePress}
        onLongPress={() => setActionsOpen(true)}
        delayLongPress={350}
        style={({ pressed }) => [
          styles.itemTrigger,
          !hasSharepic && styles.itemWithoutIcon,
          { backgroundColor: pressed ? theme.surface : 'transparent' },
        ]}
        accessibilityLabel={hasSharepic ? `${title}, ${RECENT_KIND_LABELS.chat}` : title}
        accessibilityRole="button"
      >
        <Text style={[styles.itemTitle, { color: theme.text }]} numberOfLines={1}>
          <ThreadListItemPrimitive.Title fallback="Neue Unterhaltung" />
        </Text>
        {hasSharepic && <RecentKindIcon kind="chat" theme={theme} />}
      </Pressable>
      {isActive && <View style={[styles.activeDot, { backgroundColor: colors.primary[500] }]} />}
      <MenuActionSheet
        visible={actionsOpen}
        theme={theme}
        heading={aui.threadListItem.getState().title}
        actions={buildThreadMenuActions(archived)}
        onSelect={handleMenuAction}
        onClose={() => setActionsOpen(false)}
      />
    </ThreadListItemPrimitive.Root>
  );
});

/** The two menu entries that need a surface of their own. */
type ThreadSheet = 'rename' | 'share';

/** Which row a sheet is acting on, and which sheet it is. */
interface SelectedThread {
  index: number;
  archived: boolean;
  sheet: ThreadSheet;
}

/**
 * Host for the two sheets the menu cannot hold itself. Sits inside a
 * `ThreadListItemByIndexProvider` for the selected row, so `aui.threadListItem`
 * resolves to that thread — the same reason `ThreadItemBody` reads `aui` from
 * inside the provider rather than above it. One host for the whole drawer
 * instead of a sheet per row.
 */
const ThreadSheetHost = memo(function ThreadSheetHost({
  theme,
  sheet,
  onClose,
}: {
  theme: Theme;
  sheet: ThreadSheet;
  onClose: () => void;
}) {
  const aui = useAui();
  const state = aui.threadListItem.getState();

  const rename = useCallback((title: string) => aui.threadListItem.rename(title), [aui]);

  return sheet === 'rename' ? (
    <ThreadRenameSheet
      visible
      theme={theme}
      title={state.title}
      onRename={rename}
      onClose={onClose}
    />
  ) : (
    <ThreadShareSheet visible threadId={state.remoteId ?? null} theme={theme} onClose={onClose} />
  );
});

const ThreadItem = memo(function ThreadItem({
  index,
  theme,
  onSelect,
  onOpenSheet,
  isActive,
  archived = false,
}: {
  index: number;
  theme: Theme;
  onSelect: () => void;
  onOpenSheet: (selected: SelectedThread) => void;
  isActive: boolean;
  archived?: boolean;
}) {
  const openSheet = useCallback(
    (kind: ThreadSheet) => onOpenSheet({ index, archived, sheet: kind }),
    [onOpenSheet, index, archived]
  );
  return (
    <ThreadListItemByIndexProvider index={index} archived={archived}>
      <ThreadItemBody
        theme={theme}
        archived={archived}
        onSelect={onSelect}
        onOpenSheet={openSheet}
        isActive={isActive}
      />
    </ThreadListItemByIndexProvider>
  );
});

/**
 * The archived conversations, collapsed. `ThreadListPrimitive.Items` renders
 * only the live list on React Native — unlike web's, it takes no `archived`
 * prop — so this reads `threads.archivedThreadIds` directly and addresses each
 * row by its index in that list.
 *
 * Without it, archiving would be a one-way door.
 */
const ArchivedSection = memo(function ArchivedSection({
  theme,
  onSelect,
  onOpenSheet,
}: {
  theme: Theme;
  onSelect: () => void;
  onOpenSheet: (selected: SelectedThread) => void;
}) {
  const archivedIds = useAuiState((s) => s.threads.archivedThreadIds);
  const [expanded, setExpanded] = useState(false);

  if (archivedIds.length === 0) return null;

  return (
    <View style={styles.archiveSection}>
      <Pressable
        onPress={() => setExpanded((e) => !e)}
        style={styles.archiveToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
      >
        <Ionicons name="archive-outline" size={16} color={theme.textSecondary} />
        <Text style={[styles.archiveLabel, { color: theme.textSecondary }]}>
          Archiviert ({archivedIds.length})
        </Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={theme.textSecondary}
        />
      </Pressable>
      {expanded
        ? archivedIds.map((threadId, index) => (
            <ThreadItem
              key={threadId}
              index={index}
              archived
              theme={theme}
              onSelect={onSelect}
              onOpenSheet={onOpenSheet}
              isActive={false}
            />
          ))
        : null}
    </View>
  );
});

// One flat tool list instead of the old Favoriten + Schnellstart pair: the drawer
// now mirrors web's sidebar, which lists tools rather than pinned agents (those
// live on the Grüneratoren tool's own screen). Starred tools sort to the top so
// the star still does something here. No heading above them — the rows read as
// the menu they are, and the saved line goes to the thread list.
function DrawerSections({
  theme,
  tools,
  onSelectTool,
  onOpenFriend,
}: {
  theme: Theme;
  tools: ToolDef[];
  onSelectTool: (route: AppRoute) => void;
  onOpenFriend: (target: FriendTarget) => void;
}) {
  return (
    <View>
      {tools.map((tool) => (
        <DrawerNavRow
          key={tool.id}
          theme={theme}
          title={tool.title}
          icon={<MenuIcon name={tool.icon} size={DRAWER_ICON} color={theme.text} />}
          onPress={() => onSelectTool(tool.route)}
        />
      ))}
      <FriendsSection theme={theme} onOpen={onOpenFriend} />
      <View style={[styles.sectionDivider, { backgroundColor: theme.border }]} />
    </View>
  );
}

function EmptyThreads({ theme, onNewChat }: { theme: Theme; onNewChat: () => void }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="chatbubbles-outline" size={32} color={theme.textSecondary} />
      <Text style={[styles.emptyTitle, { color: theme.text }]}>Noch keine Unterhaltungen</Text>
      <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
        Starte deine erste Unterhaltung mit dem Grünerator.
      </Text>
      <Pressable
        onPress={onNewChat}
        style={({ pressed }) => [styles.emptyButton, { opacity: pressed ? 0.8 : 1 }]}
        accessibilityRole="button"
      >
        <Ionicons name="create-outline" size={18} color={colors.white} />
        <Text style={styles.emptyButtonText}>Neue Unterhaltung</Text>
      </Pressable>
    </View>
  );
}

/**
 * The drawer's foot, laid out as ChatGPT's app does it: a new chat on the left,
 * search and settings together on the right. Search lives here rather than on
 * the tab bar, where it would take a fifth of the width for something used now
 * and then. The buttons float over the list in Liquid Glass; the drawer's own
 * surface stays opaque (docs/CLAUDE-expo.md › iOS 26).
 */
function DrawerFooter({
  theme,
  insetBottom,
  onNewChat,
  onSearch,
  onSettings,
}: {
  theme: Theme;
  insetBottom: number;
  onNewChat: () => void;
  onSearch: () => void;
  onSettings: () => void;
}) {
  return (
    <View style={[styles.footer, { paddingBottom: insetBottom + spacing.small }]}>
      {/* Not ThreadListPrimitive.New: that calls switchToNewThread() on the
          drawer's own ambient runtime, which is not the one the focused
          conversation creates — so it changed nothing and never navigated.
          Measured on device: the button was dead. Same path as the empty
          state's button, which is the one that worked. */}
      <Pressable
        onPress={onNewChat}
        accessibilityRole="button"
        accessibilityLabel="Neue Unterhaltung"
        style={({ pressed }) => pressed && styles.pressed}
      >
        <GlassSurface style={styles.newChat} tintColor={colors.primary[600]}>
          <Ionicons name="create-outline" size={20} color={colors.white} />
          <Text style={styles.newChatText}>Neu</Text>
        </GlassSurface>
      </Pressable>
      <GlassSurface style={styles.footerPill}>
        <Pressable
          onPress={onSearch}
          accessibilityRole="button"
          accessibilityLabel="Suche"
          style={({ pressed }) => [styles.footerIcon, pressed && styles.pressed]}
        >
          <Ionicons name="search" size={22} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={onSettings}
          accessibilityRole="button"
          accessibilityLabel="Einstellungen"
          style={({ pressed }) => [styles.footerIcon, pressed && styles.pressed]}
        >
          <Ionicons name="settings-outline" size={22} color={theme.text} />
        </Pressable>
      </GlassSurface>
    </View>
  );
}

const NO_ENTRIES: RecentEntry[] = [];
const entryKey = (entry: RecentEntry) => entry.key;

export const ThreadListDrawer = memo(function ThreadListDrawer({ theme: themeProp }: Props) {
  const resolvedTheme = useTheme();
  const theme = themeProp ?? resolvedTheme;
  const insets = useSafeAreaInsets();
  const aui = useAui();
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();
  const closeDrawer = useDrawerStore((s) => s.closeDrawer);
  const activeThreadId = useAuiState((s) => s.threadListItem.id);
  const isLoadingThreads = useAuiState((s) => s.threads.isLoading);
  const favouriteIds = useToolFavoritesStore((s) => s.favorites);
  const studioTools = useStudioTools();
  const toolTiles = useToolTiles();
  // The tools pinned on the Tools tab, in the order they were pinned. Links (Doku,
  // newsletter) cannot be pinned. A pin on `sharepic` or `ki-bildgenerierung` finds
  // no tool any more: both are made in the chat now.
  const tools = useMemo(() => {
    const rank = (t: ToolDef) => favouriteIds.indexOf(t.id);
    const pinnable: ToolDef[] = [
      ...studioTools,
      ...toolTiles.filter((t): t is ToolDef => !isLinkTool(t)),
    ];
    return pinnable.filter((t) => favouriteIds.includes(t.id)).sort((a, b) => rank(a) - rank(b));
  }, [favouriteIds, studioTools, toolTiles]);

  const handleNavigate = useCallback(
    (path: AppRoute) => {
      closeDrawer();
      router.push(route(path));
    },
    [closeDrawer, router]
  );

  // The drawer is a pure navigator (mirrors web's Sidebar): it pushes to the
  // focused chat-conversation screen with a fresh thread, and that screen owns
  // the agent/notebook store writes. The drawer's own `aui` runtime is NOT the
  // focused conversation's runtime (MobileChatProvider creates its own), so
  // manipulating composer/threads here would target the wrong surface.
  const handleNewChat = useCallback(() => {
    // Open before closing the drawer to avoid flashing the screen underneath
    // (see handlePress).
    openConversation(router, navigationRef.getCurrentRoute(), {
      href: routeWithParams('/(focused)/chat-conversation', { threadId: 'new' }),
      threadId: 'new',
      withAnchor: false,
    });
    closeDrawer();
  }, [closeDrawer, router, navigationRef]);

  const [selected, setSelected] = useState<SelectedThread | null>(null);
  const closeSheet = useCallback(() => setSelected(null), []);

  const handleOpenRecent = useCallback(
    (item: RecentItem) => {
      const href = recentRoute(item);
      if (!href) return;
      if (item.kind === 'chat') {
        openConversation(router, navigationRef.getCurrentRoute(), {
          href,
          threadId: item.id,
          withAnchor: false,
        });
      } else {
        router.push(href);
      }
      closeDrawer();
    },
    [closeDrawer, router, navigationRef]
  );

  const expanded = useDrawerRecentsStore((s) => s.expanded);
  const filter = useRecentsFilterStore((s) => s.filter);
  const drawerOpen = useDrawerStore((s) => s.open);
  const queryClient = useQueryClient();
  const threadIds = useAuiState((s) => s.threads.threadIds);
  const threadItems = useAuiState((s) => s.threads.threadItems);
  const hasMoreThreads = useAuiState((s) => s.threads.hasMore);
  const recents = useRecents(filter);

  // Documents and sharepics change on screens the drawer never hears about.
  useEffect(() => {
    if (!drawerOpen) return;
    void queryClient.refetchQueries({ queryKey: RECENTS_QUERY_KEY, type: 'active', stale: true });
  }, [drawerOpen, queryClient]);

  const { entries, loadNext } = useMemo(() => {
    const byId = new Map(threadItems.map((item) => [item.id, item]));
    return buildRecentEntries({
      filter,
      threads: threadIds.map((id) => byId.get(id) ?? { id }),
      hasMoreThreads,
      rows: recents.data?.items ?? [],
      hasMoreRows: recents.hasNextPage && !recents.isError,
    });
  }, [
    filter,
    threadIds,
    threadItems,
    hasMoreThreads,
    recents.data,
    recents.hasNextPage,
    recents.isError,
  ]);

  const { fetchNextPage } = recents;
  const loadMore = useCallback(() => {
    if (!expanded) return;
    if (loadNext === 'chat') void aui.threads.loadMore();
    else if (loadNext === 'row') void fetchNextPage();
  }, [aui, expanded, loadNext, fetchNextPage]);

  const renderItem = useCallback(
    ({ item }: { item: RecentEntry }): ReactElement =>
      item.type === 'thread' ? (
        <ThreadItem
          index={item.index}
          theme={theme}
          onSelect={closeDrawer}
          onOpenSheet={setSelected}
          isActive={item.key === activeThreadId}
        />
      ) : (
        <RecentRow item={item.item} theme={theme} onOpen={handleOpenRecent} />
      ),
    [theme, closeDrawer, activeThreadId, handleOpenRecent]
  );

  const usesRows = filter !== 'chat';
  const usesThreads = filter === 'all' || filter === 'chat';
  const isLoading = (usesThreads && isLoadingThreads) || (usesRows && recents.isPending);
  const failed = usesRows && recents.isError;

  // A Friend's thread is excluded from the thread list server-side, so it opens by id.
  const handleOpenFriend = useCallback(
    ({ threadId, agentId }: FriendTarget) => {
      openConversation(router, navigationRef.getCurrentRoute(), {
        href: routeWithParams('/(focused)/chat-conversation', { threadId, agentId }),
        threadId,
        withAnchor: false,
      });
      closeDrawer();
    },
    [closeDrawer, router, navigationRef]
  );

  const listHeader = useMemo(
    () => (
      <>
        <DrawerSections
          theme={theme}
          tools={tools}
          onSelectTool={handleNavigate}
          onOpenFriend={handleOpenFriend}
        />
        <RecentsHeader theme={theme} />
      </>
    ),
    [theme, tools, handleNavigate, handleOpenFriend]
  );

  const listFooter = expanded ? (
    <>
      {failed && (
        <Pressable
          onPress={() => void recents.refetch()}
          accessibilityRole="button"
          style={styles.note}
        >
          <Text style={[styles.noteText, { color: theme.textSecondary }]}>
            Nicht alles konnte geladen werden. Erneut versuchen
          </Text>
        </Pressable>
      )}
      {usesRows && recents.data?.notebooksMissing && (
        <View style={styles.note}>
          <Text style={[styles.noteText, { color: theme.textSecondary }]}>
            Notebooks sind gerade nicht erreichbar.
          </Text>
        </View>
      )}
      {usesThreads && (
        <ArchivedSection theme={theme} onSelect={closeDrawer} onOpenSheet={setSelected} />
      )}
    </>
  ) : null;

  // An empty list while it loads is not "no conversations" — the first load
  // after a cold start can take many seconds.
  const listEmpty =
    !expanded || failed || recents.data?.notebooksMissing ? null : isLoading || loadNext ? (
      <ActivityIndicator style={styles.empty} color={theme.textSecondary} />
    ) : usesThreads ? (
      <EmptyThreads theme={theme} onNewChat={handleNewChat} />
    ) : (
      <View style={styles.note}>
        <Text style={[styles.noteText, { color: theme.textSecondary }]}>
          {RECENTS_FILTERS.find(({ id }) => id === filter)?.empty}
        </Text>
      </View>
    );

  return (
    <ThreadListPrimitive.Root style={styles.container}>
      {/* Behind everything, not as the Root's backgroundColor: the mesh has to
          paint its own base, and a fill underneath it would show through the
          transparent parts of the clouds. That fill is also what dark mode
          falls back to — there the mesh is dropped entirely (`hideInDark`) and
          the drawer is a plain dark surface. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]} />
      <MeshSurface mesh={DRAWER_MESH} id="drawer" hideInDark />
      <View style={[styles.header, { paddingTop: insets.top + spacing.small }]}>
        {/* The wordmark is the way home, the way it is on web. */}
        <Pressable
          onPress={() => {
            closeDrawer();
            goHome();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Zur Startseite"
          style={({ pressed }) => (pressed ? styles.pressed : null)}
        >
          <Text style={[styles.headerTitle, { color: theme.text }]}>Grünerator</Text>
        </Pressable>
      </View>

      <FlatList
        data={expanded ? entries : NO_ENTRIES}
        keyExtractor={entryKey}
        renderItem={renderItem}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        style={styles.list}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: FOOTER_HEIGHT + insets.bottom + spacing.small },
        ]}
        ListHeaderComponent={listHeader}
        ListFooterComponent={<>{listFooter}</>}
        ListEmptyComponent={<>{listEmpty}</>}
      />

      {selected && (
        <ThreadListItemByIndexProvider index={selected.index} archived={selected.archived}>
          <ThreadSheetHost theme={theme} sheet={selected.sheet} onClose={closeSheet} />
        </ThreadListItemByIndexProvider>
      )}

      <DrawerFooter
        theme={theme}
        insetBottom={insets.bottom}
        onNewChat={handleNewChat}
        onSearch={() => handleNavigate('/(focused)/suche')}
        onSettings={() => {
          closeDrawer();
          openSettings();
        }}
      />
    </ThreadListPrimitive.Root>
  );
});

/** Height of the floating foot's buttons; the list leaves room for them. */
const FOOTER_HEIGHT = 48;

/** The drawer's single text edge, measured from the panel's left border. */
const DRAWER_EDGE = 20;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  // ── Drawer geometry ──────────────────────────────────────────────────────
  // Two vertical edges, not four. Everything without an icon — the title, the
  // divider, the conversation rows — starts at DRAWER_EDGE; rows with an
  // icon put their LABEL at DRAWER_EDGE + icon + gap, and the icon itself on the
  // same edge as the text above it. Before this the four were 16, 20, 24 and 60,
  // three of which were nobody's decision — they fell out of a container padding
  // plus a row padding.
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: DRAWER_EDGE,
    paddingRight: spacing.small,
    paddingBottom: spacing.small,
  },
  headerTitle: {
    fontFamily: BODY_FONT,
    fontSize: 24,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.6,
  },
  // The turn from navigation to „Zuletzt".
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.small,
    marginVertical: spacing.medium,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.xsmall,
  },
  archiveSection: {
    marginTop: spacing.small,
  },
  archiveToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.small,
  },
  archiveLabel: {
    ...chatType.chatLabel,
    flex: 1,
    fontWeight: '700',
  },
  itemRoot: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  // The menu wraps the row, so it is what has to claim the width — the
  // Pressable's own flex:1 only spreads inside it.
  itemMenu: {
    flex: 1,
  },
  itemTrigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingLeft: spacing.small,
    // Same height as a nav row: the two lists used 45 and 49dp, which is not a
    // distinction anybody can see — only one they can feel as unevenness.
    minHeight: ROW_HEIGHT,
    borderRadius: borderRadius.medium,
  },
  itemWithoutIcon: {
    paddingRight: spacing.small,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: spacing.small,
  },
  itemTitle: {
    ...chatType.chatBody,
    flex: 1,
    fontFamily: BODY_FONT,
  },
  note: {
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.small,
  },
  noteText: {
    ...chatType.chatLabel,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.xlarge,
    gap: spacing.small,
  },
  emptyTitle: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    fontWeight: '600',
    marginTop: spacing.xsmall,
  },
  emptyText: {
    ...chatType.chatSecondary,
    textAlign: 'center',
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    marginTop: spacing.small,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary[600],
  },
  emptyButtonText: {
    ...chatType.chatSecondary,
    fontWeight: '600',
    color: colors.white,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DRAWER_EDGE,
  },
  newChat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    height: FOOTER_HEIGHT,
    paddingHorizontal: spacing.large,
    borderRadius: borderRadius.full,
  },
  newChatText: {
    fontFamily: BODY_FONT,
    fontSize: 17,
    fontWeight: '700',
    color: colors.white,
  },
  footerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: FOOTER_HEIGHT,
    paddingHorizontal: spacing.xsmall,
    borderRadius: borderRadius.full,
  },
  footerIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
