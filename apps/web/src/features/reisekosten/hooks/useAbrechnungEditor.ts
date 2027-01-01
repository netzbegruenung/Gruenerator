/**
 * The editing state of one Abrechnung. The form works on the full claim; on
 * every change it is split again three ways: bank details go to the
 * device-local store, address and phone to the person's Reisekosten profile
 * (one copy for every claim, which the chat reads too), the rest is autosaved
 * with the Abrechnung. Bank details never leave the device; the server schema
 * strips address and phone from the Abrechnung once more.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { reisekostenKeys, updateAbrechnung } from '../api';
import { deleteBelegFile, saveBelegFile, vorhandeneBelegIds } from '../belege/belegFiles';
import { readBeleg } from '../belege/readBeleg';
import { usePrivatStore, type PrivateBank } from '../privatStore';
import { saveReisekostenProfil } from '../profil';
import { syncBelege } from '../utils/syncBelege';

import type {
  Abrechnung,
  AbrechnungStatus,
  BelegMeta,
  ReisekostenProfil,
  ReisekostenServerState,
  ReisekostenState,
} from '@gruenerator/contracts';

const AUTOSAVE_MS = 800;

export type SaveStatus = 'gespeichert' | 'speichert' | 'fehler';

/** Funktion and Wahl/Beschluss of the claim, else the profile's — a new claim starts from them. */
export function merge(
  server: ReisekostenServerState,
  profil: ReisekostenProfil,
  bank: PrivateBank
): ReisekostenState {
  const { strasse, hausnr, plz, ort, telefon } = profil;
  return {
    ...server,
    stammdaten: {
      ...server.stammdaten,
      funktion: server.stammdaten.funktion || profil.funktion,
      wahlBeschlussVom: server.stammdaten.wahlBeschlussVom || profil.wahlBeschlussVom,
      strasse,
      hausnr,
      plz,
      ort,
      telefon,
      ...bank,
    },
  };
}

export function split(
  full: ReisekostenState,
  profil: ReisekostenProfil
): {
  server: ReisekostenServerState;
  profil: ReisekostenProfil;
  bank: PrivateBank;
} {
  const { name, funktion, email, wahlBeschlussVom, strasse, hausnr, plz, ort, telefon, iban, bic } =
    full.stammdaten;
  return {
    server: {
      ...full,
      stammdaten: {
        name,
        email,
        ...(funktion !== undefined ? { funktion } : {}),
        ...(wahlBeschlussVom !== undefined ? { wahlBeschlussVom } : {}),
      },
    },
    profil: { ...profil, strasse, hausnr, plz, ort, telefon: telefon ?? '' },
    bank: { iban, bic: bic ?? '' },
  };
}

const gleichesProfil = (a: ReisekostenProfil, b: ReisekostenProfil) =>
  (Object.keys(a) as (keyof ReisekostenProfil)[]).every((k) => a[k] === b[k]);

export interface BelegUpload {
  id: string;
  dateiname: string;
  fehler?: string;
}

/**
 * `profil` is the loaded Reisekosten profile, or null when it could not be
 * loaded — then address edits stay in the form and are not saved, so an
 * outage never overwrites the stored address with a half-typed one.
 */
export function useAbrechnungEditor(
  abrechnung: Abrechnung,
  geladenesProfil: ReisekostenProfil | null
) {
  const qc = useQueryClient();
  const bank = usePrivatStore((s) => s.daten);
  const setBank = usePrivatStore((s) => s.setDaten);
  const profilSpeichern = geladenesProfil !== null;
  const [profil, setProfil] = useState<ReisekostenProfil>(
    geladenesProfil ?? {
      funktion: '',
      wahlBeschlussVom: '',
      strasse: '',
      hausnr: '',
      plz: '',
      ort: '',
      telefon: '',
    }
  );

  const [server, setServer] = useState<ReisekostenServerState>(abrechnung.state);
  const [belege, setBelege] = useState<BelegMeta[]>(abrechnung.belege);
  const [status, setStatusState] = useState<AbrechnungStatus>(abrechnung.status);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('gespeichert');
  const [uploads, setUploads] = useState<BelegUpload[]>([]);
  const [lokaleDateien, setLokaleDateien] = useState<Set<string>>(new Set());

  const state = useMemo(() => merge(server, profil, bank), [server, profil, bank]);

  useEffect(() => {
    void vorhandeneBelegIds(abrechnung.id).then(setLokaleDateien);
  }, [abrechnung.id]);

  // Autosave: skip the first render (nothing changed yet), then debounce.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setSaveStatus('speichert');
    const t = setTimeout(() => {
      updateAbrechnung(abrechnung.id, { state: server, belege })
        .then((saved) => {
          qc.setQueryData(reisekostenKeys.abrechnung(abrechnung.slug), saved);
          void qc.invalidateQueries({ queryKey: reisekostenKeys.liste });
          setSaveStatus('gespeichert');
        })
        .catch(() => setSaveStatus('fehler'));
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [server, belege, abrechnung.id, abrechnung.slug, qc]);

  // The profile autosaves on its own: it is one row for all claims.
  const profilGeaendert = useRef(false);
  useEffect(() => {
    if (!profilGeaendert.current || !profilSpeichern) return;
    setSaveStatus('speichert');
    const t = setTimeout(() => {
      saveReisekostenProfil(profil)
        .then((saved) => {
          qc.setQueryData(reisekostenKeys.profil, saved);
          setSaveStatus('gespeichert');
        })
        .catch(() => setSaveStatus('fehler'));
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [profil, profilSpeichern, qc]);

  // Async uploads finish after further edits; reading the latest state through
  // a ref keeps them from writing back a stale copy.
  const serverRef = useRef(server);
  const profilRef = useRef(profil);
  const belegeRef = useRef(belege);
  const update = useCallback(
    (patch: (s: ReisekostenState) => ReisekostenState) => {
      const vorher = profilRef.current;
      const next = split(
        patch(merge(serverRef.current, vorher, usePrivatStore.getState().daten)),
        vorher
      );
      serverRef.current = next.server;
      setServer(next.server);
      setBank(next.bank);
      if (!gleichesProfil(vorher, next.profil)) {
        profilRef.current = next.profil;
        profilGeaendert.current = true;
        setProfil(next.profil);
      }
    },
    [setBank]
  );

  const applyBelege = useCallback(
    (nextBelege: BelegMeta[], geaendert: BelegMeta[]) => {
      belegeRef.current = nextBelege;
      setBelege(nextBelege);
      update((s) => syncBelege(s, nextBelege, geaendert));
    },
    [update]
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      for (const file of files) {
        const uploadId = crypto.randomUUID();
        setUploads((u) => [...u, { id: uploadId, dateiname: file.name }]);
        try {
          const meta = await readBeleg(file);
          await saveBelegFile(abrechnung.id, meta.id, file);
          setLokaleDateien((s) => new Set(s).add(meta.id));
          applyBelege([...belegeRef.current, meta], [meta]);
          setUploads((u) => u.filter((x) => x.id !== uploadId));
        } catch {
          setUploads((u) =>
            u.map((x) => (x.id === uploadId ? { ...x, fehler: 'Konnte nicht gelesen werden' } : x))
          );
        }
      }
    },
    [abrechnung.id, applyBelege]
  );

  const updateBeleg = useCallback(
    (id: string, patch: Partial<BelegMeta>) => {
      const current = belegeRef.current;
      const before = current.find((b) => b.id === id);
      if (!before) return;
      const after = { ...before, ...patch };
      // A category change can move the beleg to another line; refill both.
      applyBelege(
        current.map((b) => (b.id === id ? after : b)),
        [before, after]
      );
    },
    [applyBelege]
  );

  const removeBeleg = useCallback(
    (id: string) => {
      const current = belegeRef.current;
      const removed = current.find((b) => b.id === id);
      void deleteBelegFile(abrechnung.id, id);
      applyBelege(
        current.filter((b) => b.id !== id),
        removed ? [removed] : []
      );
    },
    [abrechnung.id, applyBelege]
  );

  const replaceBelegFile = useCallback(
    async (id: string, file: File) => {
      await saveBelegFile(abrechnung.id, id, file);
      setLokaleDateien((s) => new Set(s).add(id));
    },
    [abrechnung.id]
  );

  const dismissUpload = useCallback(
    (id: string) => setUploads((u) => u.filter((x) => x.id !== id)),
    []
  );

  const setStatus = useCallback(
    async (next: AbrechnungStatus) => {
      setStatusState(next);
      const saved = await updateAbrechnung(abrechnung.id, { status: next });
      qc.setQueryData(reisekostenKeys.abrechnung(abrechnung.slug), saved);
      void qc.invalidateQueries({ queryKey: reisekostenKeys.liste });
    },
    [abrechnung.id, abrechnung.slug, qc]
  );

  return {
    state,
    update,
    belege,
    uploads,
    lokaleDateien,
    addFiles,
    updateBeleg,
    removeBeleg,
    replaceBelegFile,
    dismissUpload,
    status,
    setStatus,
    saveStatus,
  };
}
