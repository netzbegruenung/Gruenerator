import {
  canShareIntoGroup,
  canStartProjectChat,
  hasAustauschContent,
  projectAreaOf,
  useGroupTaskBoard,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { canWritePost } from '../components/projekte/postRules';
import { filterHiddenFeed } from '../utils/hiddenMembers';

import { openGroupFeedItem, useGroupFeed } from './useGroupContent';
import { useGroupDetails, useGroupMembers } from './useGroups';
import { useHiddenMemberIds } from './useHiddenMembers';
import { useShareItemActions } from './useShareItemActions';

/**
 * Ein Projekt und was die Person darin darf — für die Projektseite und die
 * Seiten ihrer Bereiche. Alle lesen dieselben Abfragen, jede Seite kann also
 * auch für sich geöffnet werden.
 */
export function useProjectPage(id: string | undefined) {
  const router = useRouter();
  const details = useGroupDetails(id);
  const feed = useGroupFeed(id);
  const membersQuery = useGroupMembers(id);
  const group = details.data?.group;
  const isSystem = group?.is_system === true;
  const isAdmin = !!details.data?.membership.isAdmin;
  const members = membersQuery.data ?? [];
  // Ein Projekt ist allein oder mit anderen nutzbar, egal welcher `group_type` gespeichert ist.
  const hasOthers = isSystem || members.length > 1;
  const taskBoard = useGroupTaskBoard(group && !isSystem ? id : null);

  const hiddenIds = useHiddenMemberIds();
  const items = useMemo(() => filterHiddenFeed(feed.data ?? [], hiddenIds), [feed.data, hiddenIds]);
  // Kontext für Chats; gemeinsam Erstelltes steht im Workplace, Rezepte haben eine eigene Seite.
  const context = useMemo(() => items.filter((i) => projectAreaOf(i) === 'context'), [items]);
  const recipes = useMemo(() => items.filter((i) => i.kind === 'recipe'), [items]);

  // Wie im Web: ins System-Projekt teilen nur Instanz-Admins.
  const canAdd =
    !!group &&
    canShareIntoGroup({
      is_system: group.is_system,
      isAdmin,
      archived_at: group.archived_at ?? null,
      share_policy: group.share_policy,
    });

  return {
    id: id ?? '',
    group,
    membership: details.data?.membership,
    details,
    feed,
    membersQuery,
    members,
    isSystem,
    isAdmin,
    isArchived: !!group?.archived_at,
    hasOthers,
    items,
    context,
    recipes,
    canAdd,
    canPost: !!group && canWritePost(group, isAdmin),
    showChats: !!group && canStartProjectChat(group),
    hasAustausch:
      isSystem || (group?.austausch_enabled !== false && hasOthers) || hasAustauschContent(items),
    taskBoard: taskBoard.data ?? null,
    isPending: details.isPending || feed.isPending || membersQuery.isPending,
    shareActions: useShareItemActions(id ?? null, isAdmin, hasOthers),
    open: useCallback((item: GroupFeedItem) => openGroupFeedItem(router, item), [router]),
  };
}

export type ProjectPageData = ReturnType<typeof useProjectPage>;
