/**
 * Form and rates per Gliederung (experimental; Einstellungen → Reisekosten).
 *
 * A person chooses a Gliederung — a Landesverband or the Bundesverband — in
 * the Reisekosten profile. The chat then uses, in this order:
 *   1. the Gliederung's own Vorgabe, set by its admins (LV-Admins; Instanz-
 *      Admins for `bund`),
 *   2. the built-in NRW form (Gliederung NRW or none chosen),
 *   3. the person's own Vorgabe, uploaded while the Gliederung has none,
 *   4. nothing: a statement PDF with the default rates.
 *
 * One row per (Gliederung) for admins and per (person, Gliederung) for the own
 * one; the form's bytes live in the row (see the migration).
 */
import {
  type GliederungId,
  type ReisekostenSaetze,
  type ReisekostenVorgabe,
  type ReisekostenVorgabenResponse,
  type VorgabeEbene,
  reisekostenSaetzeSchema,
} from '@gruenerator/contracts';
import { STANDARD_SAETZE } from '@gruenerator/shared/reisekosten';
import { and, eq, isNull } from 'drizzle-orm';

import {
  reisekostenVorgaben,
  type ReisekostenVorgabeRow,
} from '../../database/schema/reisekosten.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';

import { analysiereFormular, type Fuellart, type GespeichertesFeld } from './formularAnalyse.js';
import { getReisekostenProfil } from './profilService.js';

const t = reisekostenVorgaben;

export const BUND = 'bund';
export const NRW = 'nordrhein-westfalen';
/** Largest form accepted (bytes). */
export const MAX_FORMULAR_BYTES = 5 * 1024 * 1024;

export class VorgabeFehler extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 413
  ) {
    super(message);
  }
}

// ── Gliederungen ─────────────────────────────────────────────────────────────

let gliederungenCache: Array<{ id: string; name: string }> | null = null;

/** The Bundesverband, then the German Landesverbände (Reisekosten is a DE form). */
export async function listGliederungen(): Promise<Array<{ id: string; name: string }>> {
  if (gliederungenCache) return gliederungenCache;
  const rows = await getPostgresInstance().query<{ id: string; name: string }>(
    `SELECT id, name FROM landesverbaende WHERE country = 'DE' ORDER BY name`,
    []
  );
  gliederungenCache = [{ id: BUND, name: 'Bundesverband' }, ...rows];
  return gliederungenCache;
}

export async function isGliederung(id: string): Promise<boolean> {
  return (await listGliederungen()).some((g) => g.id === id);
}

/** May `userId` set the Vorgabe of `gliederung` for everyone in it? */
export async function darfGliederungBearbeiten(
  userId: string,
  gliederung: string,
  email?: string | null
): Promise<boolean> {
  if (await isInstanceAdmin(userId, email)) return true;
  if (gliederung === BUND) return false;
  const row = await getPostgresInstance().queryOne(
    'SELECT 1 FROM landesverband_admins WHERE landesverband_id = $1 AND user_id = $2',
    [gliederung, userId],
    { table: 'landesverband_admins' }
  );
  return row !== null;
}

// ── Rows ─────────────────────────────────────────────────────────────────────

async function ladeZeile(
  ebene: VorgabeEbene,
  gliederung: string,
  userId: string
): Promise<ReisekostenVorgabeRow | null> {
  const where =
    ebene === 'gliederung'
      ? and(eq(t.gliederung, gliederung), isNull(t.user_id))
      : and(eq(t.gliederung, gliederung), eq(t.user_id, userId));
  const rows = await getDrizzleInstance().select().from(t).where(where).limit(1);
  return rows[0] ?? null;
}

function felderOf(row: ReisekostenVorgabeRow): GespeichertesFeld[] {
  return Array.isArray(row.formular_felder) ? (row.formular_felder as GespeichertesFeld[]) : [];
}

function saetzeOf(row: ReisekostenVorgabeRow): ReisekostenSaetze | null {
  const parsed = reisekostenSaetzeSchema.safeParse(row.saetze);
  return parsed.success ? parsed.data : null;
}

function toVorgabe(row: ReisekostenVorgabeRow): ReisekostenVorgabe {
  return {
    ebene: row.user_id ? 'eigene' : 'gliederung',
    gliederung: row.gliederung,
    saetze: saetzeOf(row),
    saetzeAusFormular: row.saetze_aus_formular,
    saetzeFehlen: Array.isArray(row.saetze_fehlen) ? (row.saetze_fehlen as string[]) : [],
    formular:
      row.formular_bytes && row.formular_name && row.formular_art && row.formular_fuellart
        ? {
            name: row.formular_name,
            art: row.formular_art as 'pdf' | 'xlsx',
            fuellart: row.formular_fuellart as Fuellart,
            felder: felderOf(row).map(({ ref, label, key }) => ({ ref, label, key })),
            hochgeladenAm: (row.formular_hochgeladen_am ?? row.updated_at).toISOString(),
          }
        : null,
    aktualisiertAm: row.updated_at.toISOString(),
  };
}

const istEingebaut = (gliederung: string | null) => gliederung === null || gliederung === NRW;

// ── Overview ─────────────────────────────────────────────────────────────────

export interface Akteur {
  userId: string;
  email?: string | null;
}

/** The Gliederung in question: the override (LV tab) or the person's chosen one. */
async function zielGliederung(
  akteur: Akteur,
  override: string | undefined
): Promise<string | null> {
  if (override !== undefined) {
    if (!(await isGliederung(override))) throw new VorgabeFehler('Unbekannte Gliederung.', 400);
    return override;
  }
  return (await getReisekostenProfil(akteur.userId)).gliederung ?? null;
}

export async function getVorgabenUebersicht(
  akteur: Akteur,
  override?: string
): Promise<ReisekostenVorgabenResponse> {
  const [gliederungen, gliederung] = await Promise.all([
    listGliederungen(),
    zielGliederung(akteur, override),
  ]);
  const [lv, eigene, darf] = gliederung
    ? await Promise.all([
        ladeZeile('gliederung', gliederung, akteur.userId),
        ladeZeile('eigene', gliederung, akteur.userId),
        darfGliederungBearbeiten(akteur.userId, gliederung, akteur.email),
      ])
    : [null, null, false];
  const eingebaut = istEingebaut(gliederung);
  return {
    gliederungen,
    gliederung,
    eingebaut,
    landesverband: lv ? toVorgabe(lv) : null,
    eigene: eigene ? toVorgabe(eigene) : null,
    aktiv: lv ? 'landesverband' : eingebaut ? 'eingebaut' : eigene ? 'eigene' : 'keine',
    darfGliederungBearbeiten: darf,
  };
}

// ── Writes ───────────────────────────────────────────────────────────────────

async function schreibbar(akteur: Akteur, ebene: VorgabeEbene, override?: string): Promise<string> {
  const gliederung = await zielGliederung(akteur, override);
  if (!gliederung) {
    throw new VorgabeFehler('Wähle zuerst deine Gliederung in den Einstellungen.', 400);
  }
  if (
    ebene === 'gliederung' &&
    !(await darfGliederungBearbeiten(akteur.userId, gliederung, akteur.email))
  ) {
    throw new VorgabeFehler(
      gliederung === BUND
        ? 'Die Vorgaben des Bundesverbands setzen nur Instanz-Admins.'
        : 'Die Vorgaben eines Landesverbands setzen nur seine Admins.',
      403
    );
  }
  return gliederung;
}

async function upsert(
  ebene: VorgabeEbene,
  gliederung: string,
  akteur: Akteur,
  values: Partial<typeof t.$inferInsert>
): Promise<void> {
  const vorhanden = await ladeZeile(ebene, gliederung, akteur.userId);
  const db = getDrizzleInstance();
  const stamp = { ...values, updated_by: akteur.userId, updated_at: new Date() };
  if (vorhanden) {
    await db.update(t).set(stamp).where(eq(t.id, vorhanden.id));
  } else {
    await db.insert(t).values({
      gliederung,
      user_id: ebene === 'eigene' ? akteur.userId : null,
      ...stamp,
    });
  }
}

function artOf(filename: string, mimeType: string): 'pdf' | 'xlsx' {
  const name = filename.toLowerCase();
  if (name.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  if (name.endsWith('.xlsx') || mimeType.includes('spreadsheetml')) return 'xlsx';
  throw new VorgabeFehler('Nur PDF- oder Excel-Formulare (.xlsx) lassen sich hochladen.', 400);
}

export async function speichereFormular(
  akteur: Akteur,
  ebene: VorgabeEbene,
  datei: { base64: string; filename: string; mimeType: string },
  override?: string
): Promise<ReisekostenVorgabenResponse> {
  const gliederung = await schreibbar(akteur, ebene, override);
  const art = artOf(datei.filename, datei.mimeType);
  const bytes = Buffer.from(datei.base64, 'base64');
  if (bytes.length > MAX_FORMULAR_BYTES) {
    throw new VorgabeFehler('Das Formular ist größer als 5 MB.', 413);
  }
  const analyse = await analysiereFormular(bytes, art, STANDARD_SAETZE);
  const vorhanden = await ladeZeile(ebene, gliederung, akteur.userId);
  // Hand-set rates survive a new upload; read-out ones are replaced.
  const saetzeBehalten =
    vorhanden !== null && vorhanden.saetze !== null && !vorhanden.saetze_aus_formular;
  await upsert(ebene, gliederung, akteur, {
    formular_name: datei.filename.slice(0, 200),
    formular_art: analyse.art,
    formular_fuellart: analyse.fuellart,
    formular_bytes: bytes,
    formular_felder: analyse.felder,
    formular_hochgeladen_am: new Date(),
    ...(!saetzeBehalten && {
      saetze: analyse.saetze,
      saetze_aus_formular: analyse.saetze !== null,
      saetze_fehlen: analyse.saetzeFehlen,
    }),
  });
  return getVorgabenUebersicht(akteur, override);
}

export async function speichereSaetze(
  akteur: Akteur,
  ebene: VorgabeEbene,
  saetze: ReisekostenSaetze,
  override?: string
): Promise<ReisekostenVorgabenResponse> {
  const gliederung = await schreibbar(akteur, ebene, override);
  await upsert(ebene, gliederung, akteur, {
    saetze,
    saetze_aus_formular: false,
    saetze_fehlen: [],
  });
  return getVorgabenUebersicht(akteur, override);
}

export async function speichereFelder(
  akteur: Akteur,
  ebene: VorgabeEbene,
  felder: Array<{ ref: string; key: GespeichertesFeld['key'] }>,
  override?: string
): Promise<ReisekostenVorgabenResponse> {
  const gliederung = await schreibbar(akteur, ebene, override);
  const row = await ladeZeile(ebene, gliederung, akteur.userId);
  if (!row?.formular_bytes) throw new VorgabeFehler('Es ist kein Formular hochgeladen.', 404);
  const keyByRef = new Map(felder.map((f) => [f.ref, f.key]));
  const neu = felderOf(row).map((f) =>
    keyByRef.has(f.ref) ? { ...f, key: keyByRef.get(f.ref)! } : f
  );
  await upsert(ebene, gliederung, akteur, { formular_felder: neu });
  return getVorgabenUebersicht(akteur, override);
}

export async function loescheVorgabe(
  akteur: Akteur,
  ebene: VorgabeEbene,
  override?: string
): Promise<ReisekostenVorgabenResponse> {
  const gliederung = await schreibbar(akteur, ebene, override);
  const row = await ladeZeile(ebene, gliederung, akteur.userId);
  if (row) await getDrizzleInstance().delete(t).where(eq(t.id, row.id));
  return getVorgabenUebersicht(akteur, override);
}

/** The uploaded file itself, for download. */
export async function formularDatei(
  akteur: Akteur,
  ebene: VorgabeEbene,
  override?: string
): Promise<{ bytes: Buffer; name: string; art: 'pdf' | 'xlsx' } | null> {
  const gliederung = await zielGliederung(akteur, override);
  if (!gliederung) return null;
  const row = await ladeZeile(ebene, gliederung, akteur.userId);
  if (!row?.formular_bytes || !row.formular_name) return null;
  return {
    bytes: row.formular_bytes,
    name: row.formular_name,
    art: row.formular_art as 'pdf' | 'xlsx',
  };
}

// ── For the chat ─────────────────────────────────────────────────────────────

export type AktiveVorgabe =
  | { art: 'eingebaut'; gliederung: GliederungId | null }
  | {
      art: 'vorgabe';
      gliederung: GliederungId;
      name: string;
      quelle: 'landesverband' | 'eigene';
      saetze: ReisekostenSaetze;
      /** Rates came from neither the form nor a person: the defaults. */
      saetzeStandard: boolean;
      formular: {
        art: 'pdf' | 'xlsx';
        fuellart: Fuellart;
        bytes: Buffer;
        felder: GespeichertesFeld[];
        name: string;
      } | null;
    };

/** What the person's claims use right now — see the header for the order. */
export async function aktiveVorgabe(userId: string): Promise<AktiveVorgabe> {
  const { gliederung } = await getReisekostenProfil(userId);
  if (!gliederung) return { art: 'eingebaut', gliederung: null };
  const lv = await ladeZeile('gliederung', gliederung, userId);
  if (!lv && istEingebaut(gliederung)) return { art: 'eingebaut', gliederung };
  const row = lv ?? (await ladeZeile('eigene', gliederung, userId));
  const name = (await listGliederungen()).find((g) => g.id === gliederung)?.name ?? gliederung;
  const saetze = row ? saetzeOf(row) : null;
  return {
    art: 'vorgabe',
    gliederung,
    name,
    quelle: lv ? 'landesverband' : 'eigene',
    saetze: saetze ?? STANDARD_SAETZE,
    saetzeStandard: saetze === null,
    formular:
      row?.formular_bytes && row.formular_art && row.formular_fuellart
        ? {
            art: row.formular_art as 'pdf' | 'xlsx',
            fuellart: row.formular_fuellart as Fuellart,
            bytes: row.formular_bytes,
            felder: felderOf(row),
            name: row.formular_name ?? 'formular',
          }
        : null,
  };
}

/** Tests only. */
export function clearGliederungenCache(): void {
  gliederungenCache = null;
}
