import { getContractsClient } from '@gruenerator/shared/api';
import { groupDetailsKey, newSinceVisit, type GroupFeedItem } from '@gruenerator/shared/groups';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

interface ProjectNewsInput {
  groupId: string;
  isMember: boolean;
  /** Gespeicherter Lesestand der Person; fehlt er (erster Besuch, alter Server), gibt es kein „Neu“. */
  lastSeenAt: string | null;
  items: readonly GroupFeedItem[];
  currentUserId: string | null;
}

/**
 * Was seit dem letzten Besuch neu ist (wie `useProjectReadState` im Web):
 * gerechnet wird mit dem Stand beim Öffnen, gesetzt wird der neue Stand beim
 * Verlassen der Projektseite. Der Aufräumer hängt an ihr, nicht am Fokus: die
 * Seiten darüber (Workplace, Austausch, Chat) verlassen das Projekt nicht.
 */
export function useProjectNews({
  groupId,
  isMember,
  lastSeenAt,
  items,
  currentUserId,
}: ProjectNewsInput) {
  // Beim ersten Rendern mit Mitgliedschaft festhalten; ändert sich in der Sitzung nicht mehr.
  const [visit, setVisit] = useState<{ groupId: string; since: string | null } | null>(null);
  // Im Render setzen statt im Effect: so gibt es keinen Zwischenstand mit falschem `since`.
  if (isMember && visit?.groupId !== groupId) setVisit({ groupId, since: lastSeenAt });
  const since = visit?.groupId === groupId ? visit.since : null;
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

  const newKeys = useMemo(
    () => new Set(newSinceVisit(items, since, currentUserId).latest.map((i) => i.key)),
    [items, since, currentUserId]
  );
  return { newKeys };
}
