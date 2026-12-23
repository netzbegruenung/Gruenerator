import { type MarketplaceItemOf, type MarketplacePlatform } from '@gruenerator/contracts';
import { useQuery } from '@tanstack/react-query';

import { apiErrorFromResponse, getContractsClient } from '../api/index.js';

/** Root of the Canva row's query, for pull-to-refresh. */
export const CANVA_VORLAGEN_QUERY_KEY = ['vorlagen-canva'] as const;

/** The most liked Marktplatz-Vorlagen that open in Canva, for the viewer's country (Workplace, web and app). */
export function useCanvaVorlagen(limit: number, platform: MarketplacePlatform = 'web') {
  return useQuery({
    queryKey: [...CANVA_VORLAGEN_QUERY_KEY, limit, platform],
    staleTime: 60_000,
    queryFn: async (): Promise<MarketplaceItemOf<'template'>[]> => {
      const res = await getContractsClient().marketplace.list({
        query: { kinds: 'template', templateType: 'canva', sort: 'beliebt', limit, platform },
      });
      if (res.status !== 200) {
        throw apiErrorFromResponse(res, 'Canva-Vorlagen konnten nicht geladen werden.');
      }
      return res.body.sections.flatMap((s) =>
        s.items.filter((i): i is MarketplaceItemOf<'template'> => i.kind === 'template')
      );
    },
  });
}
