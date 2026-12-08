import { useAgentStore } from '@gruenerator/chat/stores';
import { getContractsClient, getGlobalApiClient } from '@gruenerator/shared/api';
import { type GroupFeedItem, groupDetailsKey } from '@gruenerator/shared/groups';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { getDevBypassUserId } from '../../../../../utils/devBypassUser';
import { isDesktopApp } from '../../../../../utils/platform';
import { useMarkGroupSeen } from '../../../hooks/useGroups';
import {
  newSinceLabel,
  newSinceVisit,
  summaryPrompt,
  tabOfItem,
  type ProjectTab,
} from '../projectView';

interface ReadStateInput {
  groupId: string;
  isMember: boolean;
  /** Gespeicherter Lesestand der Person (`group_memberships.last_seen_at`). */
  lastSeenAt: string | null | undefined;
  items: GroupFeedItem[];
  currentUserId: string | null;
  projectName: string;
  /** Offener Reiter: ein besuchter Reiter verliert seinen Punkt. */
  view: ProjectTab;
  onErrorMessage: ((msg: string) => void) | undefined;
}

/**
 * „Neu seit dem letzten Besuch": rechnet mit dem Stand beim Öffnen; gesetzt
 * wird der neue Stand erst mit „Alles gelesen" oder beim Verlassen der Seite —
 * sonst wäre alles Neue schon beim ersten Abruf wieder weg.
 */
export function useProjectReadState({
  groupId,
  isMember,
  lastSeenAt,
  items,
  currentUserId,
  projectName,
  view,
  onErrorMessage,
}: ReadStateInput) {
  const navigate = useNavigate();
  const [visit, setVisit] = useState<{ groupId: string; since: string | null } | null>(null);
  useEffect(() => {
    if (!isMember || visit?.groupId === groupId) return;
    setVisit({ groupId, since: lastSeenAt ?? null });
  }, [isMember, visit, groupId, lastSeenAt]);
  const visitSince = visit?.groupId === groupId ? visit.since : null;
  const news = useMemo(
    () => newSinceVisit(items, visitSince, currentUserId),
    [items, visitSince, currentUserId]
  );

  const [readGroupId, setReadGroupId] = useState<string | null>(null);
  const allRead = readGroupId === groupId;
  const markGroupSeen = useMarkGroupSeen(groupId);
  const markAllRead = useCallback(() => {
    setReadGroupId(groupId);
    markGroupSeen.mutate(undefined, {
      onError: (err: Error) =>
        onErrorMessage?.(err.message || 'Lesestand konnte nicht gespeichert werden.'),
    });
  }, [groupId, markGroupSeen, onErrorMessage]);

  // Beim Verlassen (anderes Projekt, andere Seite) gilt alles als gesehen.
  // Direkt über den Client: der Hook ist schon an die neue groupId gebunden,
  // wenn der Aufräumer der alten läuft.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!isMember) return;
    // Der Cache zieht sofort nach: der nächste Besuch rechnet sonst mit dem alten Stand.
    const touchCache = () =>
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
    // Neuladen oder Tab schließen räumt nichts mehr auf: dort läuft nur eine
    // Anfrage mit `keepalive` zu Ende. Desktop (Token statt Cookie) nimmt den Client.
    let sentWhileHidden = false;
    const sendOnLeave = () => {
      if (sentWhileHidden) return;
      sentWhileHidden = true;
      if (isDesktopApp()) {
        void getContractsClient()
          .groups.markGroupSeen({ params: { groupId }, body: {} })
          .catch(() => {});
        return;
      }
      const devUser = getDevBypassUserId();
      const base = getGlobalApiClient().defaults.baseURL ?? '/api';
      void fetch(`${base}/auth/groups/${encodeURIComponent(groupId)}/seen`, {
        method: 'PUT',
        keepalive: true,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(devUser && { 'x-dev-auth-user': devUser }),
        },
        body: '{}',
      }).catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') sendOnLeave();
      else sentWhileHidden = false;
    };
    window.addEventListener('pagehide', sendOnLeave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', sendOnLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      touchCache();
      void getContractsClient()
        .groups.markGroupSeen({ params: { groupId }, body: {} })
        .catch(() => {});
    };
  }, [groupId, isMember, queryClient]);

  const newLabel = visitSince ? newSinceLabel(visitSince) : '';
  const summarizeNews = useCallback(() => {
    const store = useAgentStore.getState();
    // Privat: die Zusammenfassung ist für mich, nicht für das Team.
    store.setPendingGroup(groupId, false);
    store.setPendingMessage(summaryPrompt(projectName, newLabel, news.latest));
    void navigate('/chat');
  }, [groupId, projectName, newLabel, news.latest, navigate]);

  // Ein besuchter Reiter verliert seinen Punkt; der Lesestand selbst bleibt bis zum Verlassen.
  // Schlüssel mit groupId: ein Projektwechsel ohne Neumontage startet frisch.
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<string>>(new Set());
  const visited = (tab: ProjectTab) => visitedTabs.has(`${groupId}:${tab}`);
  useEffect(() => {
    const key = `${groupId}:${view}`;
    if (!visitedTabs.has(key)) setVisitedTabs((prev) => new Set(prev).add(key));
  }, [groupId, view, visitedTabs]);
  const newCounts = allRead
    ? {}
    : {
        austausch: visited('austausch') ? 0 : news.posts.length,
        office: visited('office')
          ? 0
          : news.contents.filter((i) => tabOfItem(i) === 'office').length,
        studio: visited('studio')
          ? 0
          : news.contents.filter((i) => tabOfItem(i) === 'studio').length,
      };

  return { visitSince, news, newLabel, allRead, markAllRead, summarizeNews, newCounts };
}
