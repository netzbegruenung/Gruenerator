/**
 * The part of a claim that never reaches the server: the bank details. Kept per
 * device in localStorage and prefilled into every Abrechnung; the official form
 * gets them drawn in by the browser. A claim made in the chat leaves them blank
 * for handwriting.
 *
 * Address and phone lived here until 14.12.2026; they moved to the server
 * profile (Einstellungen → Reisekosten) so the chat can fill them in. Version 2
 * keeps a stored address as `altAnschrift` until `useReisekostenProfil` has
 * handed it to an empty profile once.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface PrivateBank {
  iban: string;
  bic: string;
}

export interface AltAnschrift {
  strasse: string;
  hausnr: string;
  plz: string;
  ort: string;
  telefon: string;
}

/**
 * Placeholder bank details until a real solution exists — the well-known
 * Commerzbank test IBAN, valid by checksum and not anyone's account.
 */
export const MUSTER_IBAN = 'DE89 3704 0044 0532 0130 00';
export const MUSTER_BIC = 'COBADEFFXXX';

const EMPTY: PrivateBank = { iban: MUSTER_IBAN, bic: MUSTER_BIC };

interface PrivatStore {
  daten: PrivateBank;
  altAnschrift: AltAnschrift | null;
  setDaten: (patch: Partial<PrivateBank>) => void;
  clearAltAnschrift: () => void;
}

type V1 = { daten?: Partial<AltAnschrift & PrivateBank> };

/** v1 → v2: keep the bank details, park the address for its move to the server. */
export function migratePrivat(persisted: unknown, version: number): PrivatStore {
  if (version >= 2) return persisted as PrivatStore;
  const alt = (persisted as V1 | null)?.daten ?? {};
  const anschrift: AltAnschrift = {
    strasse: alt.strasse ?? '',
    hausnr: alt.hausnr ?? '',
    plz: alt.plz ?? '',
    ort: alt.ort ?? '',
    telefon: alt.telefon ?? '',
  };
  return {
    daten: { iban: alt.iban ?? MUSTER_IBAN, bic: alt.bic ?? MUSTER_BIC },
    altAnschrift: Object.values<string>({ ...anschrift }).some((v) => v.trim()) ? anschrift : null,
  } as PrivatStore;
}

export const usePrivatStore = create<PrivatStore>()(
  persist(
    (set) => ({
      daten: EMPTY,
      altAnschrift: null,
      setDaten: (patch) => set((s) => ({ daten: { ...s.daten, ...patch } })),
      clearAltAnschrift: () => set({ altAnschrift: null }),
    }),
    {
      name: 'gruenerator-reisekosten-privat',
      version: 2,
      storage: createJSONStorage(() => localStorage),
      migrate: migratePrivat,
    }
  )
);

export function istMusterIban(iban: string): boolean {
  return iban.replace(/\s/g, '') === MUSTER_IBAN.replace(/\s/g, '');
}
