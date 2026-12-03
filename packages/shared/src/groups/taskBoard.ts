/**
 * Aufgaben-Board eines Projekts: ein ins Projekt geteiltes Kanban-Board, dessen
 * offene Karten die Projektseite nach Fälligkeit zeigt. Lesen alle Mitglieder,
 * verknüpfen nur Projekt-Admins (der Server prüft).
 */
import { type GroupTaskBoardResponse } from '@gruenerator/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiErrorFromResponse, getContractsClient } from '../api/index.js';

export const groupTaskBoardKey = (id: string) => ['groupTaskBoard', id] as const;

export const useGroupTaskBoard = (groupId: string | null | undefined) =>
  useQuery({
    queryKey: groupTaskBoardKey(groupId ?? ''),
    queryFn: async (): Promise<GroupTaskBoardResponse> => {
      const res = await getContractsClient().groups.getGroupTaskBoard({
        params: { groupId: groupId ?? '' },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Die Aufgaben konnten nicht geladen werden.');
      return res.body;
    },
    enabled: !!groupId,
    staleTime: 60 * 1000,
    meta: { silent: true },
  });

export const useSetGroupTaskBoard = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (boardId: string | null): Promise<void> => {
      const res = await getContractsClient().groups.setGroupTaskBoard({
        params: { groupId },
        body: { boardId },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Das Board ließ sich nicht verknüpfen.');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: groupTaskBoardKey(groupId) }),
  });
};
