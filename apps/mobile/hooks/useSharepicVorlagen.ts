import { type PrintVorlage, type SharepicVorlage } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

// The server picks the country from the profile, so the key carries no locale.
// Web's key adds the admin-only `land` override; mobile has no such switch.
const KEY = ['sharepic-vorlagen'] as const;

export function useSharepicVorlagen() {
  return useQuery({
    queryKey: KEY,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<SharepicVorlage[]> => {
      const res = await getContractsClient().sharepicVorlagen.list();
      if (res.status === 200) return res.body.vorlagen;
      throw new Error('Vorlagen konnten nicht geladen werden.');
    },
  });
}

/** The print Vorlagen (business cards, posters, flyers) of the viewer's country, like web's `printVorlagenQuery`. */
export function usePrintVorlagen() {
  return useQuery({
    queryKey: ['print-vorlagen'] as const,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<PrintVorlage[]> => {
      const res = await getContractsClient().sharepicVorlagen.print({ query: {} });
      if (res.status === 200) return res.body.vorlagen;
      throw new Error('Vorlagen konnten nicht geladen werden.');
    },
  });
}
