import { fetchItemUsage, getContractsClient, itemUsageKey } from '@gruenerator/shared/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

export type ItemUsageType = 'notebook' | 'project';

/**
 * Nutzung je Eintrag als `{ itemId → { useCount, lastUsedAt } }` — dieselbe
 * Abfrage wie im Web (`useItemUsage`), für „Zuletzt" und die Projekt-Sortierung.
 */
export function useItemUsage(type: ItemUsageType) {
  return useQuery({
    queryKey: itemUsageKey(type),
    queryFn: () => fetchItemUsage(type),
    staleTime: 60_000,
  });
}

/**
 * Zählt das Öffnen einer Seite als eine Nutzung (wie im Web), einmal je Id und
 * Mount. Fire-and-forget: ein fehlgeschlagener Eintrag stört die Seite nie.
 */
export function useRecordItemUsage(type: ItemUsageType, itemId: string | null) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!itemId) return;
    void getContractsClient()
      .itemUsage.recordUsage({ body: { type, item_id: itemId } })
      .then(() => queryClient.invalidateQueries({ queryKey: itemUsageKey(type) }))
      .catch(() => {});
  }, [type, itemId, queryClient]);
}
