/**
 * The fixed details of every claim (Einstellungen → Reisekosten): Funktion,
 * Wahl/Beschluss, address and phone, stored on the server so the chat can fill
 * them in. Shared by the settings tab and the Abrechnung editor.
 */
import { type ReisekostenProfil } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { reisekostenKeys } from './api';
import { usePrivatStore } from './privatStore';

export const LEERES_PROFIL: ReisekostenProfil = {
  funktion: '',
  wahlBeschlussVom: '',
  strasse: '',
  hausnr: '',
  plz: '',
  ort: '',
  telefon: '',
};

export const reisekostenProfilQuery = queryOptions({
  queryKey: reisekostenKeys.profil,
  queryFn: async (): Promise<ReisekostenProfil> => {
    const res = await getContractsClient().reisekosten.getProfil();
    if (res.status !== 200) throw new ApiError(res.status, 'Angaben nicht geladen');
    return res.body;
  },
});

export async function saveReisekostenProfil(profil: ReisekostenProfil): Promise<ReisekostenProfil> {
  const res = await getContractsClient().reisekosten.putProfil({ body: profil });
  if (res.status !== 200) throw new ApiError(res.status, 'Speichern fehlgeschlagen');
  return res.body;
}

const hatAnschrift = (p: ReisekostenProfil) =>
  [p.strasse, p.hausnr, p.plz, p.ort, p.telefon].some((v) => v.trim());

/**
 * The profile, plus the one-time move of an address this browser still holds
 * from before 14.12.2026: into an empty profile it is saved, next to a filled
 * one it is dropped (the server copy wins).
 */
export function useReisekostenProfil() {
  const qc = useQueryClient();
  const query = useQuery(reisekostenProfilQuery);
  const altAnschrift = usePrivatStore((s) => s.altAnschrift);
  const clearAltAnschrift = usePrivatStore((s) => s.clearAltAnschrift);
  const moving = useRef(false);

  useEffect(() => {
    const profil = query.data;
    if (!profil || !altAnschrift || moving.current) return;
    if (hatAnschrift(profil)) {
      clearAltAnschrift();
      return;
    }
    moving.current = true;
    saveReisekostenProfil({ ...profil, ...altAnschrift })
      .then((saved) => {
        qc.setQueryData(reisekostenKeys.profil, saved);
        clearAltAnschrift();
      })
      .catch(() => undefined)
      .finally(() => {
        moving.current = false;
      });
  }, [query.data, altAnschrift, clearAltAnschrift, qc]);

  return query;
}
