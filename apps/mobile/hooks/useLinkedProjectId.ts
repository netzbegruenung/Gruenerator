import { getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

import { UUID_RE } from './useLinkedThreadId';

/**
 * The project id a link names. A calendar link carries the web's Notion-style slug
 * (`ortsverband-abcd23`), which the project queries cannot take; a UUID passes through
 * without a request. `id` is null while resolving, and when there is nothing to show.
 */
export function useLinkedProjectId(slugOrId: string) {
  const isSlug = !UUID_RE.test(slugOrId);
  const { data, isError, refetch } = useQuery({
    queryKey: ['group', 'resolve', slugOrId],
    enabled: isSlug,
    retry: false,
    queryFn: async () => {
      const res = await getContractsClient().groups.resolveGroup({ params: { slugOrId } });
      if (res.status === 200) return res.body.id;
      if (res.status === 404) return null;
      throw new Error(`resolveGroup: ${res.status}`);
    },
  });
  return {
    id: isSlug ? (data ?? null) : slugOrId,
    isMissing: data === null,
    isError,
    retry: () => void refetch(),
  };
}
