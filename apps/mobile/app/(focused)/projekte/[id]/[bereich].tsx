import { isApiErrorWithStatus } from '@gruenerator/shared/api';
import {
  austauschItems,
  buildGroupInviteUrl,
  newSinceVisit,
  summaryPrompt,
  newSinceLabel,
  useGroupInstructions,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import * as Clipboard from 'expo-clipboard';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller';

import { SkeletonRows } from '../../../../components/common';
import { CalendarList } from '../../../../components/meetings/CalendarList';
import {
  PROJECT_NOT_FOUND,
  useHasProjectCalendar,
} from '../../../../components/meetings/useCalendar';
import { ActivityRows } from '../../../../components/projekte/ActivityRows';
import { buildAddActions } from '../../../../components/projekte/addMenu';
import { MembersArea } from '../../../../components/projekte/areas/MembersArea';
import { AustauschFeed } from '../../../../components/projekte/AustauschFeed';
import { GroupCommentsSheet } from '../../../../components/projekte/GroupCommentsSheet';
import { notebookItems } from '../../../../components/projekte/knowledgeMenu';
import {
  isProjectArea,
  PROJECT_AREA_TITLES,
  type ProjectArea,
} from '../../../../components/projekte/projectAreas';
import { ProjectChatList } from '../../../../components/projekte/ProjectChatList';
import {
  projectChatRoute,
  resetForProjectChat,
} from '../../../../components/projekte/projectChatStart';
import { ProjectCloudSourcesCard } from '../../../../components/projekte/ProjectCloudSourcesCard';
import { ProjectKnowledgeList } from '../../../../components/projekte/ProjectKnowledgeList';
import { ProjectLinks } from '../../../../components/projekte/ProjectLinks';
import { ProjectCard } from '../../../../components/projekte/ProjectList';
import { ProjectRecipesCard } from '../../../../components/projekte/ProjectRecipesCard';
import { ProjectScreen } from '../../../../components/projekte/ProjectScreen';
import { useProjectSurface } from '../../../../components/projekte/projectSurface';
import { ProjectTasksCard } from '../../../../components/projekte/ProjectTasksCard';
import { RecipeSettings } from '../../../../components/projekte/settings/RecipeSettings';
import { canShareInviteLink } from '../../../../components/projekte/settingsRules';
import { shareProjectInvite } from '../../../../components/projekte/shareInvite';
import { useBearerToken } from '../../../../hooks/useGroupContent';
import { useLinkedProjectId } from '../../../../hooks/useLinkedProjectId';
import { useProjectAddActions } from '../../../../hooks/useProjectAddActions';
import { useProjectPage } from '../../../../hooks/useProjectPage';
import { usePullToRefresh } from '../../../../hooks/usePullToRefresh';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { BODY_FONT, spacing } from '../../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../../theme/layout';

type HeaderMenu = NonNullable<ComponentProps<typeof ProjectScreen>['menu']>;

/** Ein Bereich des Projekts auf eigener Seite; „Hinzufügen“ und „Anpassen“ liegen hier. */
export default function ProjektBereichScreen() {
  const { id, bereich } = useLocalSearchParams<{ id: string; bereich: string }>();
  if (!isProjectArea(bereich)) {
    return <Redirect href={{ pathname: '/(focused)/projekte/[id]', params: { id } }} />;
  }
  return <LinkedArea link={id} area={bereich} />;
}

/** A link can name the project by its slug; everything below takes the id. */
function LinkedArea({ link, area }: { link: string; area: ProjectArea }) {
  const project = useLinkedProjectId(link);
  if (project.id) return <AreaScreen id={project.id} area={area} />;
  return (
    <ProjectScreen title={PROJECT_AREA_TITLES[area]}>
      {project.isMissing || project.isError ? (
        <ProjectUnavailable onRetry={project.isError ? project.retry : null} />
      ) : (
        <SkeletonRows count={4} leading={44} />
      )}
    </ProjectScreen>
  );
}

/** No project to show: with `onRetry` it failed to load, without there is none to be had. */
function ProjectUnavailable({ onRetry }: { onRetry: (() => void) | null }) {
  const surface = useProjectSurface();
  return (
    <KeyboardAwareScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.text, { color: surface.text }]}>
        {onRetry ? 'Das Projekt konnte nicht geladen werden.' : PROJECT_NOT_FOUND}
      </Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" style={styles.summarize}>
          <Text style={[styles.text, styles.bold, { color: surface.icon }]}>Erneut versuchen</Text>
        </Pressable>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

function AreaScreen({ id, area }: { id: string; area: ProjectArea }) {
  const { beitrag, suche } = useLocalSearchParams<{ beitrag?: string; suche?: string }>();
  const router = useRouter();
  const surface = useProjectSurface();
  const project = useProjectPage(id);
  const { group } = project;
  const hasCalendar = useHasProjectCalendar(project.isSystem);
  const refresh = usePullToRefresh(() =>
    Promise.all([project.feed.refetch(), project.membersQuery.refetch()])
  );
  const add = useProjectAddActions(id);
  const token = useBearerToken();
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const [query, setQuery] = useState('');
  const [commentsFor, setCommentsFor] = useState<GroupFeedItem | null>(null);
  const { data: instructions = '' } = useGroupInstructions(area === 'anweisungen' ? id : null);

  const push = (
    pathname: '/(focused)/projekte/[id]/beitrag' | '/(focused)/projekte/[id]/anweisungen-bearbeiten'
  ) => router.push({ pathname, params: { id } });
  const openPost = (shareId: string) =>
    router.push({
      pathname: '/(focused)/projekte/[id]/[bereich]',
      params: { id, bereich: 'austausch', beitrag: shareId },
    });
  // „Im Austausch besprechen“: der Eintrag steht dort als Beitrag, sobald er gezeigt wird.
  const onDiscuss = project.hasAustausch
    ? (item: GroupFeedItem) => {
        if (item.share) openPost(item.share.shareId);
      }
    : null;

  // Neu ist, was seit dem letzten Besuch dazukam; der Lesestand springt erst beim Verlassen des Projekts.
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
  const since = project.membership?.last_seen_at ?? null;
  const news = useMemo(
    () => newSinceVisit(project.items, since, currentUserId).latest,
    [project.items, since, currentUserId]
  );
  const summarize = () => {
    if (!group || !since) return;
    resetForProjectChat();
    router.push(
      projectChatRoute({
        groupId: id,
        text: summaryPrompt(group.name, newSinceLabel(since), news),
        teamShared: false,
      })
    );
  };

  const notice = useNoticeStore((s) => s.show);
  const invite = (action: string) => {
    if (!group) return;
    if (action === 'mail') {
      router.push({ pathname: '/(focused)/projekte/[id]/einladen', params: { id } });
    } else if (action === 'share') {
      shareProjectInvite(group, (e) => notice('error', e.message));
    } else if (group.join_token) {
      void Clipboard.setStringAsync(buildGroupInviteUrl(group.join_token)).then(() =>
        notice('success', 'Einladungslink kopiert.')
      );
    }
  };

  const plus = (
    label: string,
    actions: HeaderMenu['actions'],
    onSelect: HeaderMenu['onSelect']
  ): HeaderMenu => ({
    icon: 'add',
    sfSymbol: 'plus',
    label,
    heading: label,
    actions,
    onSelect,
    disabled: add.busy,
  });
  const menu = ((): HeaderMenu | null => {
    switch (area) {
      case 'kontext':
        return project.canAdd ? plus('Hinzufügen', buildAddActions(), add.run) : null;
      case 'austausch':
        return project.canPost
          ? plus('Hinzufügen', [{ id: 'post', title: 'Neuer Beitrag' }], () =>
              push('/(focused)/projekte/[id]/beitrag')
            )
          : null;
      case 'anweisungen':
        return project.isAdmin && !project.isArchived
          ? {
              icon: 'create-outline',
              sfSymbol: 'square.and.pencil',
              label: 'Anpassen',
              heading: 'Anweisungen',
              actions: [{ id: 'edit', title: 'Anpassen' }],
              onSelect: () => push('/(focused)/projekte/[id]/anweisungen-bearbeiten'),
            }
          : null;
      case 'mitglieder':
        return group && !project.isSystem && canShareInviteLink(group, project.isAdmin)
          ? {
              icon: 'person-add-outline',
              sfSymbol: 'person.badge.plus',
              label: 'Einladen',
              heading: 'Einladen',
              actions: [
                { id: 'mail', title: 'Per E-Mail einladen' },
                { id: 'copy', title: 'Einladungslink kopieren' },
                { id: 'share', title: 'Einladungslink teilen' },
              ],
              onSelect: invite,
            }
          : null;
      default:
        return null;
    }
  })();

  // A list of its own, outside the scroll view; a link can name it where there is none.
  if (area === 'kalender') {
    if (group && !hasCalendar) {
      return <Redirect href={{ pathname: '/(focused)/projekte/[id]', params: { id } }} />;
    }
    const { isError, error, refetch } = project.details;
    // The server answers 403 to anyone who is not a member, also for a project that is gone.
    const isMissing = isApiErrorWithStatus(error, 403) || isApiErrorWithStatus(error, 404);
    return (
      <ProjectScreen title={PROJECT_AREA_TITLES[area]}>
        {group ? (
          <CalendarList groupId={id} />
        ) : isError ? (
          <ProjectUnavailable onRetry={isMissing ? null : () => void refetch()} />
        ) : (
          <SkeletonRows count={4} leading={44} />
        )}
      </ProjectScreen>
    );
  }

  const body = ((): ReactNode => {
    if (!group || project.isPending) return <SkeletonRows count={4} leading={44} />;
    if (project.feed.isError) {
      return (
        <Pressable onPress={() => void project.feed.refetch()} accessibilityRole="button">
          <Text style={[styles.text, { color: surface.text }]}>
            Inhalte konnten nicht geladen werden. Tippen zum Wiederholen.
          </Text>
        </Pressable>
      );
    }
    switch (area) {
      case 'austausch':
        return (
          <AustauschFeed
            groupId={id}
            token={token}
            items={austauschItems(project.items, new Set(), beitrag ?? null)}
            query={query}
            canShare={project.canAdd}
            focusShareId={beitrag ?? null}
            scrollRef={scrollRef}
            shareActions={project.shareActions}
            onOpen={project.open}
            onShowComments={setCommentsFor}
          />
        );
      case 'aktivitaet':
        return (
          <View>
            {project.showChats && news.length >= 2 ? (
              <Pressable onPress={summarize} accessibilityRole="button" style={styles.summarize}>
                <Text style={[styles.text, styles.bold, { color: surface.icon }]}>
                  Neues zusammenfassen
                </Text>
              </Pressable>
            ) : null}
            <ProjectCard>
              <View style={styles.activity}>
                <ActivityRows
                  items={project.items}
                  newKeys={new Set(news.map((i) => i.key))}
                  limit={project.items.length}
                  onOpen={(item) =>
                    item.kind === 'post' && item.share
                      ? openPost(item.share.shareId)
                      : project.open(item)
                  }
                />
              </View>
            </ProjectCard>
          </View>
        );
      case 'anweisungen':
        return (
          <Text
            style={[styles.text, { color: instructions.trim() ? surface.text : surface.muted }]}
          >
            {instructions.trim() ||
              'Noch keine Anweisungen. Sie gelten für jeden Chat in diesem Projekt.'}
          </Text>
        );
      case 'kontext': {
        const notebooks = notebookItems(project.context);
        const files = project.context.filter((i) => i.kind !== 'notebook');
        return (
          <>
            <ProjectKnowledgeList
              title="Dateien und Texte"
              searchLabel="Im Kontext suchen"
              emptyText={
                project.canAdd
                  ? 'Noch kein Kontext. Mit „+“ lädst du Dateien hoch oder legst Texte an, die Chats in diesem Projekt nutzen.'
                  : 'Noch kein Kontext.'
              }
              items={files}
              onOpen={project.open}
              shareActions={project.shareActions}
              onDiscuss={onDiscuss}
            />
            {notebooks.length > 0 ? (
              <ProjectKnowledgeList
                title="Notebooks"
                searchLabel="In Notebooks suchen"
                items={notebooks}
                onOpen={project.open}
                shareActions={project.shareActions}
                onDiscuss={onDiscuss}
              />
            ) : null}
          </>
        );
      }
      case 'rezepte':
        return (
          <>
            <ProjectRecipesCard
              groupId={id}
              items={project.recipes}
              canAdd={project.canAdd}
              landesverband={group.landesverband ?? null}
              onOpen={project.open}
              shareActions={project.shareActions}
              onDiscuss={onDiscuss}
            />
            {project.isAdmin ? <RecipeSettings groupId={id} group={group} /> : null}
          </>
        );
      case 'chats':
        return <ProjectChatList groupId={id} />;
      case 'wiederkehrend':
        return <ProjectTasksCard groupId={id} archived={project.isArchived} />;
      case 'links':
        return <ProjectLinks links={group.links ?? []} />;
      case 'cloud':
        return (
          <ProjectCloudSourcesCard
            groupId={id}
            isAdmin={project.isAdmin}
            archived={project.isArchived}
          />
        );
      case 'mitglieder':
        return <MembersArea project={project} />;
    }
  })();

  return (
    <ProjectScreen
      title={PROJECT_AREA_TITLES[area]}
      menu={menu}
      {...(area === 'austausch' && {
        search: {
          placeholder: 'Im Austausch suchen',
          focus: suche === '1',
          onChange: setQuery,
        },
      })}
    >
      <KeyboardAwareScrollView
        ref={scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl {...refresh} />}
      >
        {body}
      </KeyboardAwareScrollView>
      <GroupCommentsSheet
        groupId={id}
        item={commentsFor}
        isAdmin={project.isAdmin}
        isSystem={project.isSystem}
        onClose={() => setCommentsFor(null)}
      />
    </ProjectScreen>
  );
}

const styles = StyleSheet.create({
  activity: { paddingTop: 10 },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    paddingBottom: spacing.xxlarge * 2,
    gap: 14,
  },
  summarize: { minHeight: 44, justifyContent: 'center' },
  text: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 23 },
  bold: { fontWeight: '700' },
});
