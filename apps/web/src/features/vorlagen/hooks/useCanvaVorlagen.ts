import { type MarketplaceItemOf } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

/** The most liked Marktplatz-Vorlagen that open in Canva, for the viewer's country. */
export function useCanvaVorlagen(limit: number) {
  return useQuery({
    queryKey: ['vorlagen-canva', limit],
    staleTime: 60_000,
    queryFn: async (): Promise<MarketplaceItemOf<'template'>[]> => {
      const res = await getContractsClient().marketplace.list({
        query: { kinds: 'template', templateType: 'canva', sort: 'beliebt', limit },
      });
      if (res.status !== 200) {
        throw new ApiError(res.status, 'Canva-Vorlagen konnten nicht geladen werden.');
      }
      return res.body.sections.flatMap((s) =>
        s.items.filter((i): i is MarketplaceItemOf<'template'> => i.kind === 'template')
      );
    },
  });
}
