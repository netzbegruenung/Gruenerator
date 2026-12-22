import { type CreateMemoryBody, type UserMemory } from '@gruenerator/contracts';
import { apiErrorFromResponse, getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const MEMORIES_KEY = ['memories'] as const;

/**
 * „Gedächtnis“ eines Projekts: was sich der Grünerator für diese Person nur hier
 * merkt. Der Server liefert alle Einträge der Person; hier bleiben die des Projekts.
 */
export function useProjectMemories(groupId: string) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: MEMORIES_KEY });
  const list = useQuery({
    queryKey: MEMORIES_KEY,
    queryFn: async (): Promise<UserMemory[]> => {
      const res = await getContractsClient().memory.list();
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body.memories;
    },
    select: (memories) => memories.filter((m) => m.groupId === groupId),
  });
  const add = useMutation({
    mutationFn: async (body: Pick<CreateMemoryBody, 'kind' | 'text'>) => {
      const res = await getContractsClient().memory.create({ body: { ...body, groupId } });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await getContractsClient().memory.remove({ params: { id }, body: {} });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: refresh,
  });
  return { list, add, remove };
}
