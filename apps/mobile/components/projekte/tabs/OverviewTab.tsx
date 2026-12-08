import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  projectAreaOf,
  tabOfItem,
  timelineEntries,
  timelineSentence,
  type GroupFeedItem,
  type GroupMember,
  type NewSinceVisit,
} from '@gruenerator/shared/groups';
import { type ComponentProps, type ReactNode, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type ShareItemActions } from '../../../hooks/useShareItemActions';
import { useTheme } from '../../../hooks/useTheme';
import { BODY_FONT, colors, spacing } from '../../../theme';
import { SkeletonRows } from '../../common';
import { notebookItems, recipeItems } from '../knowledgeMenu';
import { overviewCards } from '../overviewCards';
import { ProjectChatComposer } from '../ProjectChatComposer';
import { ProjectCloudSourcesCard } from '../ProjectCloudSourcesCard';
import { ProjectInstructionsCard } from '../ProjectInstructionsCard';
import { ProjectKnowledgeList } from '../ProjectKnowledgeList';
import { ProjectLinks } from '../ProjectLinks';
import { ProjectMembersPreview } from '../ProjectMembersPreview';
import { ProjectNewCard } from '../ProjectNewCard';
import { ProjectRecipesCard } from '../ProjectRecipesCard';
import { type AppProjectTab } from '../projectTabs';
import { ProjectTasksCard } from '../ProjectTasksCard';
import { useProjekteTone } from '../projekteTone';

const TIMELINE_SHOWN = 5;

/** Die Sicht der Person auf die Karten; fehlt ein Feld (alter Server), `null`. */
export interface OverviewLayoutPrefs {
  order: readonly string[] | null;
  hidden: readonly string[] | null;
  main: readonly string[] | null;
}

interface OverviewTabProps {
  groupId: string;
  groupName: string;
  landesverband: string | null;
  archived: boolean;
  chatsSharedDefault: boolean;
  links: ComponentProps<typeof ProjectLinks>['links'];
  isSystem: boolean;
  isTeam: boolean;
  isAdmin: boolean;
  canAdd: boolean;
  /** Chats starten darf, wer Mitglied ist und das Projekt nicht System oder archiviert ist. */
  showChats: boolean;
  items: readonly GroupFeedItem[];
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  members: GroupMember[];
  prefs: OverviewLayoutPrefs;
  views: readonly AppProjectTab[];
  onOpenTab: (tab: AppProjectTab) => void;
  onOpen: (item: GroupFeedItem) => void;
  onShowMembers: () => void;
  shareActions: ShareItemActions | null;
  onDiscuss: ((item: GroupFeedItem) => void) | null;
  news: {
    label: string;
    latest: NewSinceVisit;
    allRead: boolean;
    onMarkAllRead: () => void;
    onSummarize: (() => void) | null;
  };
}

/**
 * Reiter „Übersicht“: Chat-Composer, „Neu seit …“, der feste Block „Projekt“
 * (Anweisungen, Rezepte, Notebooks, Kontext) und dann die Karten der Person in
 * ihrer Reihenfolge (`overviewCards`) — dieselbe Sicht wie im Web.
 */
export function OverviewTab(props: OverviewTabProps) {
  const {
    groupId,
    isSystem,
    isTeam,
    isAdmin,
    canAdd,
    items,
    shareActions,
    onDiscuss,
    onOpen,
    views,
    onOpenTab,
  } = props;
  const theme = useTheme();
  const tone = useProjekteTone();

  const itemList = useMemo(() => [...items], [items]);
  const recipes = useMemo(() => recipeItems(itemList), [itemList]);
  const notebooks = useMemo(() => notebookItems(itemList), [itemList]);
  // Kontext: alles, was weder Notebook noch Rezept ist und zum Bereich „Kontext“ zählt.
  const context = useMemo(
    () =>
      itemList.filter(
        (i) => projectAreaOf(i) === 'context' && i.kind !== 'notebook' && i.kind !== 'recipe'
      ),
    [itemList]
  );
  const cards = overviewCards({
    isSystem,
    isTeam,
    hasChats: props.showChats,
    hasLinks: props.links.length > 0,
    order: props.prefs.order,
    hidden: props.prefs.hidden,
    main: props.prefs.main,
  });
  const newKeys = useMemo(
    () => new Set(props.news.latest.latest.map((i) => i.key)),
    [props.news.latest.latest]
  );
  const timeline = useMemo(
    () => timelineEntries(itemList, newKeys, TIMELINE_SHOWN),
    [itemList, newKeys]
  );

  const goTo = (item: GroupFeedItem) => {
    const target = tabOfItem(item);
    if (target && (views as readonly string[]).includes(target)) onOpenTab(target as AppProjectTab);
    else onOpen(item);
  };

  const renderCard = (card: ProjectSidebarCard): ReactNode => {
    switch (card) {
      case 'aktivitaet':
        return timeline.length === 0 ? null : (
          <View key={card} style={[styles.card, { backgroundColor: theme.card }]}>
            <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
              Zuletzt
            </Text>
            {timeline.map(({ item, isNew }) => {
              const s = timelineSentence(item);
              const sentence = [s.lead, s.object ? `„${s.object}“` : null, s.after]
                .filter(Boolean)
                .join(' ');
              const text = item.sharedByName ? `${sentence} von ${item.sharedByName}` : sentence;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => goTo(item)}
                  accessibilityRole="button"
                  accessibilityLabel={isNew ? `Neu: ${text}` : text}
                  style={styles.timelineRow}
                >
                  {isNew ? (
                    <View
                      style={[styles.dot, { backgroundColor: tone.accent }]}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    />
                  ) : (
                    <View style={styles.dot} />
                  )}
                  <Text style={[styles.rowText, { color: theme.text }]} numberOfLines={2}>
                    {text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      case 'wiederkehrend':
        return <ProjectTasksCard key={card} groupId={groupId} archived={props.archived} />;
      case 'cloud':
        return (
          <ProjectCloudSourcesCard
            key={card}
            groupId={groupId}
            isAdmin={isAdmin}
            archived={props.archived}
          />
        );
      case 'links':
        return <ProjectLinks key={card} links={props.links} />;
      case 'mitglieder':
        return (
          <ProjectMembersPreview
            key={card}
            members={props.members}
            onShowAll={props.onShowMembers}
          />
        );
      default:
        return null;
    }
  };

  return (
    <View style={styles.padded}>
      {props.showChats ? (
        <ProjectChatComposer
          groupId={groupId}
          groupName={props.groupName}
          sharedDefault={props.chatsSharedDefault}
          canShare={canAdd}
        />
      ) : null}
      {!props.news.allRead ? (
        <ProjectNewCard
          label={props.news.label}
          news={props.news.latest}
          onOpenTab={(target) => {
            if ((views as readonly string[]).includes(target)) onOpenTab(target);
          }}
          onMarkAllRead={props.news.onMarkAllRead}
          onSummarize={props.news.onSummarize}
        />
      ) : null}

      {/* Fester Block „Projekt“: bestimmt, womit jeder Chat hier arbeitet. */}
      {!isSystem ? <ProjectInstructionsCard groupId={groupId} /> : null}
      {props.isPending ? (
        <SkeletonRows count={3} leading={44} />
      ) : props.isError ? (
        <Pressable onPress={props.onRetry} accessibilityRole="button">
          <Text style={[styles.emptyLine, { color: colors.semantic.error }]}>
            Inhalte konnten nicht geladen werden. Tippen zum Wiederholen.
          </Text>
        </Pressable>
      ) : (
        <>
          {/* Im System-Projekt nur, wenn es etwas zu zeigen oder anzulegen gibt (wie im Web). */}
          {!isSystem || canAdd || recipes.length > 0 ? (
            <ProjectRecipesCard
              groupId={groupId}
              items={recipes}
              canAdd={canAdd}
              landesverband={props.landesverband}
              onOpen={onOpen}
              shareActions={shareActions}
              onDiscuss={onDiscuss}
            />
          ) : null}
          {notebooks.length > 0 || (canAdd && !isSystem) ? (
            <ProjectKnowledgeList
              title="Notebooks"
              searchLabel="In Notebooks suchen"
              emptyText={
                canAdd
                  ? 'Noch kein Notebook. Füge über „+“ › „Vorhandenes hinzufügen“ eins hinzu, dann können Chats in diesem Projekt darin suchen.'
                  : 'Noch kein Notebook.'
              }
              items={notebooks}
              onOpen={onOpen}
              shareActions={shareActions}
              onDiscuss={onDiscuss}
            />
          ) : null}
          <ProjectKnowledgeList
            title="Kontext"
            searchLabel="Im Kontext suchen"
            emptyText={
              canAdd
                ? 'Noch kein Kontext. Mit „+“ lädst du Dateien hoch oder legst Texte an, die Chats in diesem Projekt nutzen.'
                : 'Noch kein Kontext.'
            }
            items={context}
            onOpen={onOpen}
            shareActions={shareActions}
            onDiscuss={onDiscuss}
          />
        </>
      )}

      {cards.map(renderCard)}
    </View>
  );
}

const styles = StyleSheet.create({
  padded: { paddingHorizontal: spacing.medium, gap: 14 },
  card: { borderRadius: 16, padding: 16, gap: 6 },
  title: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rowText: { flex: 1, fontFamily: BODY_FONT, fontSize: 15 },
  emptyLine: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    textAlign: 'center',
    paddingHorizontal: spacing.large,
    paddingTop: spacing.large,
  },
});
