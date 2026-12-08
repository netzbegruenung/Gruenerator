import { getContractsClient } from '@gruenerator/shared/api';
import {
  groupDetailsKey,
  newCountsByTab,
  newSinceLabel,
  newSinceVisit,
  useMarkGroupSeen,
  type GroupFeedItem,
  type ProjectTab,
} from '@gruenerator/shared/groups';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useNoticeStore } from '../stores/noticeStore';

interface ProjectNewsInput {
  groupId: string;
  isMember: boolean;
  /** Gespeicherter Lesestand der Person; fehlt er (erster Besuch, alter Server), gibt es kein „Neu“. */
  lastSeenAt: string | null;
  items: readonly GroupFeedItem[];
  currentUserId: string | null;
  activeTab: ProjectTab;
}

/**
 * „Neu seit dem letzten Besuch“ (wie `useProjectReadState` im Web): gerechnet
 * wird mit dem Stand beim Öffnen, gesetzt wird der neue Stand mit „Alles
 * gelesen“ oder beim Verlassen der Projekt-Hülle. Der Aufräumer hängt an der
 * Hülle, nicht am Fokus: Unterbildschirme (Beitrag, Info, Chat) verlassen das
 * Projekt nicht.
 */
export function useProjectNews({
  groupId,
  isMember,
  lastSeenAt,
  items,
  currentUserId,
  activeTab,
}: ProjectNewsInput) {
  // Beim ersten Rendern mit Mitgliedschaft festhalten; ändert sich in der Sitzung nicht mehr.
  const [visit, setVisit] = useState<{ groupId: string; since: string | null } | null>(null);
  // Im Render setzen statt im Effect: so gibt es keinen Zwischenstand mit falschem `since`.
  if (isMember && visit?.groupId !== groupId) setVisit({ groupId, since: lastSeenAt });
  const since = visit?.groupId === groupId ? visit.since : null;
  const news = useMemo(
    () => newSinceVisit(items, since, currentUserId),
    [items, since, currentUserId]
  );
  const label = since ? newSinceLabel(since) : '';

  const [readGroupId, setReadGroupId] = useState<string | null>(null);
  const allRead = readGroupId === groupId;
  const markGroupSeen = useMarkGroupSeen(groupId);
  const markAllRead = useCallback(() => {
    setReadGroupId(groupId);
    markGroupSeen.mutate(undefined, {
      onError: (error: Error) =>
        useNoticeStore
          .getState()
          .show('error', error.message || 'Lesestand konnte nicht gespeichert werden.'),
    });
  }, [groupId, markGroupSeen]);

  // Beim Verlassen der Hülle gilt alles als gesehen. Direkt über den Client:
  // die Mutation gehört zur Komponente, die dabei verschwindet. Fehler sind egal.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!isMember) return;
    return () => {
      // Der Cache zieht sofort nach: der nächste Besuch rechnet sonst mit dem alten Stand.
      queryClient.setQueryData<{ membership?: Record<string, unknown> }>(
        groupDetailsKey(groupId),
        (old) =>
          old?.membership
            ? {
                ...old,
                membership: { ...old.membership, last_seen_at: new Date().toISOString() },
              }
            : old
      );
      void getContractsClient()
        .groups.markGroupSeen({ params: { groupId }, body: {} })
        .catch(() => {});
    };
  }, [groupId, isMember, queryClient]);

  // Ein besuchter Reiter verliert seinen Punkt; der Lesestand selbst bleibt bis zum Verlassen.
  const [visited, setVisited] = useState<{ groupId: string; tabs: ReadonlySet<ProjectTab> }>({
    groupId,
    tabs: new Set(),
  });
  if (visited.groupId !== groupId || !visited.tabs.has(activeTab)) {
    const tabs = visited.groupId === groupId ? visited.tabs : new Set<ProjectTab>();
    setVisited({ groupId, tabs: new Set(tabs).add(activeTab) });
  }
  const dots = useMemo(() => {
    if (allRead) return {};
    const counts = newCountsByTab(news, visited.tabs);
    return Object.fromEntries(Object.entries(counts).filter(([, n]) => (n ?? 0) > 0)) as Partial<
      Record<ProjectTab, number>
    >;
  }, [allRead, news, visited.tabs]);

  return { news, label, allRead, markAllRead, dots };
}
