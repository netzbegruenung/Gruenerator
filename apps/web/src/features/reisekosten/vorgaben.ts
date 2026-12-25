/**
 * Gliederung, form and rates (Einstellungen → Reisekosten, experimental): the
 * Gliederung a person belongs to and the blank form + rates of it (or the
 * person's own while the Gliederung has none).
 */
import {
  reisekostenVorgabenResponseSchema,
  type FormFieldKey,
  type ReisekostenProfil,
  type ReisekostenSaetze,
  type ReisekostenVorgabenResponse,
  type VorgabeEbene,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { fileToBase64 } from '@gruenerator/shared/utils/fileToBase64';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { reisekostenKeys } from './api';

const client = () => getContractsClient().reisekosten;

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

export const vorgabenKey = (gliederung?: string) =>
  ['reisekosten', 'vorgaben', gliederung ?? 'gewaehlt'] as const;

/** Server text of a refused request, so the person sees why. */
function fehlerText(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
    return body.error;
  }
  return fallback;
}

type Antwort = { status: number; body: unknown };

function antwort(res: Antwort, fallback: string): ReisekostenVorgabenResponse {
  if (res.status !== 200) throw new Error(fehlerText(res.body, fallback));
  // The contracts client does not check the body; an unexpected one becomes an
  // error state here instead of a crash in every view that reads the lists.
  const parsed = reisekostenVorgabenResponseSchema.safeParse(res.body);
  if (!parsed.success) throw new Error(fallback);
  return parsed.data;
}

export function dateiUrl(ebene: VorgabeEbene, gliederung?: string): string {
  const query = gliederung ? `?gliederung=${encodeURIComponent(gliederung)}` : '';
  return `${API_BASE}/reisekosten/vorgaben/${ebene}/datei${query}`;
}

export function useVorgaben(gliederung?: string) {
  return useQuery({
    queryKey: vorgabenKey(gliederung),
    queryFn: async () =>
      antwort(
        await client().getVorgaben({ query: { gliederung } }),
        'Das Formular konnte nicht geladen werden.'
      ),
  });
}

/** Saving the chosen Gliederung with the other details unchanged. */
export function useGliederungWaehlen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      profil,
      gliederung,
    }: {
      profil: ReisekostenProfil;
      gliederung: string | null;
    }) => {
      const res = await client().putProfil({ body: { ...profil, gliederung } });
      if (res.status !== 200) throw new Error(fehlerText(res.body, 'Nicht gespeichert.'));
      return res.body;
    },
    onSuccess: (saved) => {
      qc.setQueryData(reisekostenKeys.profil, saved);
      void qc.invalidateQueries({ queryKey: ['reisekosten', 'vorgaben'] });
    },
  });
}

export type VorgabeAktion =
  | { art: 'hochladen'; file: File }
  | { art: 'saetze'; saetze: ReisekostenSaetze }
  | { art: 'felder'; felder: { ref: string; key: FormFieldKey | null }[] }
  | { art: 'entfernen' };

export function useVorgabeAktion(ebene: VorgabeEbene, gliederung?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (aktion: VorgabeAktion) => {
      const base = { params: { ebene }, query: { gliederung } };
      switch (aktion.art) {
        case 'hochladen':
          return antwort(
            await client().putVorgabeFormular({
              ...base,
              body: {
                base64: await fileToBase64(aktion.file),
                filename: aktion.file.name,
                mimeType: aktion.file.type || 'application/octet-stream',
              },
            }),
            'Das Formular konnte nicht ausgewertet werden.'
          );
        case 'saetze':
          return antwort(
            await client().putVorgabeSaetze({ ...base, body: { saetze: aktion.saetze } }),
            'Die Sätze konnten nicht gespeichert werden.'
          );
        case 'felder':
          return antwort(
            await client().putVorgabeFelder({ ...base, body: { felder: aktion.felder } }),
            'Die Zuordnung konnte nicht gespeichert werden.'
          );
        case 'entfernen':
          return antwort(
            await client().deleteVorgabe(base),
            'Das Formular konnte nicht entfernt werden.'
          );
      }
    },
    onSuccess: (data) => {
      qc.setQueryData(vorgabenKey(gliederung), data);
      if (gliederung) void qc.invalidateQueries({ queryKey: vorgabenKey() });
      else void qc.invalidateQueries({ queryKey: ['reisekosten', 'vorgaben'] });
    },
  });
}
