import { type WorkplaceManifest, workplaceManifestSchema } from '@gruenerator/contracts';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { getContractsClient } from '../../api/index.js';
import { buildWorkplaceManifest, type WorkplaceAudience } from '../../studio/workplace.js';

export const WORKPLACE_MANIFEST_QUERY_KEY = ['workplace', 'manifest'] as const;

/**
 * The Workplace's sections and format tiles from `GET /api/workplace`. Until
 * the answer lands, and whenever it cannot (offline, an older server), the
 * same manifest built from this build's own list stands in, so the page never
 * waits on it and never stays empty.
 */
export function useWorkplaceManifest(audience: WorkplaceAudience): WorkplaceManifest {
  const { instance, isAdmin, hasSites, hasKiSchnitt = isAdmin } = audience;
  const fallback = useMemo(
    () => buildWorkplaceManifest({ instance, isAdmin, hasSites, hasKiSchnitt }),
    [instance, isAdmin, hasSites, hasKiSchnitt]
  );
  const query = useQuery({
    // The server answers per person; a change of rights is a new answer.
    queryKey: [...WORKPLACE_MANIFEST_QUERY_KEY, isAdmin, hasSites, hasKiSchnitt],
    queryFn: async () => {
      const res = await getContractsClient().workplace.getManifest();
      if (res.status !== 200) throw new Error(`workplace manifest: HTTP ${res.status}`);
      // ts-rest does not check response bodies. A 200 that is not a manifest
      // (a proxy page, a test's catch-all) would otherwise crash the page on
      // `sections`; it counts as no answer, and the fallback stands in.
      const parsed = workplaceManifestSchema.safeParse(res.body);
      if (!parsed.success) throw new Error('workplace manifest: unexpected body');
      return parsed.data;
    },
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
  return query.data ?? fallback;
}
