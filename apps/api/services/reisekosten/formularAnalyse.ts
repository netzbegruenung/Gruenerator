/**
 * An uploaded Reisekosten form of a Gliederung other than NRW (experimental):
 * find its fields, match them to the claim values (`FORM_FIELD_KEYS`) and read
 * the rates it states — once, on upload. Filling a claim into it afterwards is
 * deterministic (`formularFuellen.ts`); a person can correct both results in
 * Einstellungen → Reisekosten.
 *
 * Fields, by file:
 * - PDF with AcroForm fields: the fields themselves (`acroform`).
 * - flat PDF: the boxes under printed labels, as the PDF-Editor finds them (`flach`).
 * - Excel: the model names the cell each value goes in, from the first sheet's
 *   labels (`zellen`).
 *
 * The model only matches and reads; nothing it returns is trusted beyond the
 * closed key set and the rate bounds of `reisekostenSaetzeSchema`.
 */
import {
  FORM_FIELD_KEYS,
  formFieldKeySchema,
  reisekostenSaetzeSchema,
  type FormFieldKey,
  type ReisekostenSaetze,
} from '@gruenerator/contracts';
import { z } from 'zod';

import { createLogger } from '../../utils/logger.js';
import { aiObject } from '../ai/generate.js';
import { detectAnchorFields, readPage, type PdfjsModule } from '../pdfForm/pdfAnchors.js';
import { readFormFields } from '../pdfForm/pdfFormService.js';
import { fromZod } from '../sharepicCreator/draftValidation.js';

const log = createLogger('reisekostenFormularAnalyse');

/** A field as stored in `reisekosten_vorgaben.formular_felder`. */
export interface GespeichertesFeld {
  ref: string;
  label: string;
  key: FormFieldKey | null;
  /** Flat PDF only: where the value is drawn (1-based page, PDF points from the page frame). */
  box?: { page: number; x: number; y: number; width: number; height: number };
}

export type Fuellart = 'acroform' | 'flach' | 'zellen';

export interface FormularAnalyse {
  art: 'pdf' | 'xlsx';
  fuellart: Fuellart;
  felder: GespeichertesFeld[];
  saetze: ReisekostenSaetze | null;
  /** Rate fields the form did not state. */
  saetzeFehlen: string[];
}

export class FormularNichtLesbarError extends Error {}

const MAX_TEXT = 12_000;
const MAX_FELDER = 150;

/** What each key means, for the model. */
const KEY_BEDEUTUNG: Record<FormFieldKey, string> = {
  name: 'Name der reisenden Person',
  funktion: 'Funktion / Amt der Person',
  wahlBeschlussVom: 'Datum der Wahl bzw. des Beschlusses, das die Reise begründet',
  strasse: 'Straße (ohne Hausnummer)',
  hausnr: 'Hausnummer',
  email: 'E-Mail',
  plzOrt: 'PLZ und Wohnort',
  telefon: 'Telefon',
  iban: 'IBAN',
  bic: 'BIC',
  anlass: 'Anlass / Zweck der Reise',
  ziel: 'Reiseziel / Ort der Veranstaltung',
  beginnDatum: 'Datum des Reisebeginns',
  beginnZeit: 'Uhrzeit des Reisebeginns',
  rueckkehrDatum: 'Datum der Rückkehr',
  rueckkehrZeit: 'Uhrzeit der Rückkehr',
  bahn: 'Bahnkosten (€)',
  oepnv: 'Kosten Nahverkehr (€)',
  kfzKm: 'gefahrene Kilometer mit dem Pkw',
  kfzBetrag: 'Erstattung Pkw-Kilometer (€)',
  kfzMehrKm: 'Pkw-Kilometer über der Obergrenze (mit Beschluss)',
  kfzMehrBetrag: 'Erstattung der Mehr-Kilometer (€)',
  kradKm: 'Kilometer mit Motorrad/Roller',
  kradBetrag: 'Erstattung Motorrad-Kilometer (€)',
  miete: 'Mietwagen / Carsharing (€)',
  taxi: 'Taxi (€)',
  sonstiges: 'sonstige Fahrtkosten (€)',
  summeFahrtkosten: 'Summe der Fahrtkosten (€)',
  summeVerpflegung: 'Summe Verpflegungsmehraufwand / Tagegeld (€)',
  uebernachtungBeleg: 'Übernachtung laut Beleg (€)',
  naechte: 'Anzahl der Übernachtungen ohne Beleg',
  uebernachtungPauschal: 'Übernachtungspauschale (€)',
  summeUebernachtung: 'Summe Übernachtungskosten (€)',
  gesamtbetrag: 'Gesamtbetrag (€)',
  spende: 'davon Spende an die Partei (€)',
  auszahlung: 'Auszahlungsbetrag (€)',
  datum: 'Datum der Unterschrift / Antragsdatum',
};

const SAETZE_BEDEUTUNG: Record<keyof ReisekostenSaetze, string> = {
  kmSatzPkw: 'Kilometerpauschale Pkw in €/km',
  kmSatzMotorrad: 'Kilometerpauschale Motorrad/Roller in €/km',
  kmObergrenze:
    'Kilometer, die ohne Vorstandsbeschluss erstattet werden (null = keine Grenze genannt)',
  verpflegungEintaegig: 'Verpflegungspauschale eintägige Reise in €',
  verpflegungAnreiseAbreise: 'Verpflegungspauschale An- und Abreisetag in €',
  verpflegungZwischentag: 'Verpflegungspauschale voller Tag (24 h) in €',
  eintaegigMinStunden: 'Mindestabwesenheit in Stunden für die eintägige Pauschale',
  abzugFruehstueck: 'Abzug für gestelltes Frühstück in €',
  abzugHauptmahlzeit: 'Abzug für gestelltes Mittag- oder Abendessen in €',
  uebernachtungPauschale: 'Übernachtungspauschale ohne Beleg je Nacht in €',
  fristMonate: 'Frist zur Einreichung in Monaten',
};

const SAETZE_KEYS = Object.keys(SAETZE_BEDEUTUNG) as Array<keyof ReisekostenSaetze>;

const antwortSchema = z.object({
  zuordnung: z.array(
    z.object({
      ref: z.string(),
      key: formFieldKeySchema.nullable(),
      /** Excel only: the label the cell belongs to. */
      label: z.string().optional(),
    })
  ),
  saetze: z.record(z.string(), z.number().nullable()),
});

// ── Reading the file ─────────────────────────────────────────────────────────

interface Kandidaten {
  art: 'pdf' | 'xlsx';
  fuellart: Fuellart;
  felder: GespeichertesFeld[];
  text: string;
}

async function pdfText(bytes: Buffer): Promise<string> {
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsModule;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true })
    .promise;
  const zeilen: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 6); p++) {
    const geo = await readPage(pdfjs, doc, p);
    zeilen.push(geo.items.map((i) => i.str).join(' '));
  }
  return zeilen.join('\n').slice(0, MAX_TEXT);
}

async function pdfKandidaten(bytes: Buffer): Promise<Kandidaten> {
  const text = await pdfText(bytes);
  const acro = (await readFormFields(bytes)).filter(
    (f) => f.renderable && !f.readOnly && f.type === 'text'
  );
  if (acro.length > 0) {
    return {
      art: 'pdf',
      fuellart: 'acroform',
      felder: acro.slice(0, MAX_FELDER).map((f) => ({ ref: f.name, label: f.label, key: null })),
      text,
    };
  }
  const anker = (await detectAnchorFields(bytes)).filter((f) => f.kind === 'text' && f.emptyBelow);
  if (anker.length === 0) {
    throw new FormularNichtLesbarError(
      'In diesem PDF wurden keine Felder gefunden. Lade das Formular als ausfüllbares PDF oder als Excel hoch.'
    );
  }
  const gesehen = new Map<string, number>();
  return {
    art: 'pdf',
    fuellart: 'flach',
    felder: anker.slice(0, MAX_FELDER).map((f) => {
      // The label doubles as the name and repeats ("Datum", "Betrag"): number the repeats.
      const n = (gesehen.get(f.name) ?? 0) + 1;
      gesehen.set(f.name, n);
      return { ref: n > 1 ? `${f.name} (${n})` : f.name, label: f.name, key: null, box: f.box };
    }),
    text,
  };
}

async function xlsxKandidaten(bytes: Buffer): Promise<Kandidaten> {
  const XLSX = await import('xlsx');
  let wb;
  try {
    wb = XLSX.read(bytes, { type: 'buffer' });
  } catch {
    throw new FormularNichtLesbarError('Die Excel-Datei ließ sich nicht öffnen.');
  }
  const name = wb.SheetNames[0];
  const sheet = name ? wb.Sheets[name] : undefined;
  if (!sheet) throw new FormularNichtLesbarError('Die Excel-Datei hat kein Tabellenblatt.');
  const zeilen: string[] = [];
  for (const [addr, cell] of Object.entries(sheet)) {
    if (addr.startsWith('!')) continue;
    const c = cell as { v?: unknown; w?: string };
    const wert = c.w ?? (c.v === undefined ? '' : String(c.v));
    if (wert.trim()) zeilen.push(`${addr}: ${wert.trim().slice(0, 120)}`);
  }
  if (zeilen.length === 0) throw new FormularNichtLesbarError('Das erste Tabellenblatt ist leer.');
  return {
    art: 'xlsx',
    fuellart: 'zellen',
    felder: [],
    text: `Blatt „${name}“, nicht leere Zellen:\n${zeilen.join('\n')}`.slice(0, MAX_TEXT),
  };
}

export async function leseKandidaten(bytes: Buffer, art: 'pdf' | 'xlsx'): Promise<Kandidaten> {
  return art === 'pdf' ? pdfKandidaten(bytes) : xlsxKandidaten(bytes);
}

// ── Matching ─────────────────────────────────────────────────────────────────

const SYSTEM = `Du richtest ein Reisekosten-Formular einer Gliederung von BÜNDNIS 90/DIE GRÜNEN für das automatische Ausfüllen ein.

Du bekommst den Text des Formulars und entweder seine Felder oder (bei Excel) seine Zellen. Du lieferst:
1. "zuordnung": welcher Wert der Abrechnung in welches Feld gehört.
2. "saetze": die Erstattungssätze, die im Formular stehen.

REGELN:
- Ordne nur zu, was eindeutig passt. Passt kein Wert, ist key null. Jeder Wert höchstens einmal, außer das Formular verlangt ihn erkennbar mehrfach (z. B. Datum an zwei Stellen).
- Bei Excel ist ref die Zelladresse, in die der Wert geschrieben wird (meist rechts neben oder unter der Beschriftung, nie die Beschriftung selbst), und label die Beschriftung dazu. Nenne nur Zellen für Werte, die du zuordnest.
- Sätze nur, wenn sie im Formular stehen; sonst null. Beträge als Zahl in Euro (0,30 €/km → 0.3). Erfinde nichts und setze keine gesetzlichen Werte ein.`;

function zuordnungsPrompt(k: Kandidaten): string {
  const keys = FORM_FIELD_KEYS.map((key) => `- ${key}: ${KEY_BEDEUTUNG[key]}`).join('\n');
  const saetze = SAETZE_KEYS.map((key) => `- ${key}: ${SAETZE_BEDEUTUNG[key]}`).join('\n');
  const felder =
    k.fuellart === 'zellen'
      ? 'FELDER: keine vorgegeben — nenne die Zielzellen selbst (siehe Regeln).'
      : `FELDER (ref | Beschriftung):\n${k.felder.map((f) => `- ${f.ref} | ${f.label}`).join('\n')}`;
  return `WERTE DER ABRECHNUNG (key: Bedeutung):\n${keys}\n\nSÄTZE (Name: Bedeutung):\n${saetze}\n\n${felder}\n\nTEXT DES FORMULARS:\n${k.text}`;
}

const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    zuordnung: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ref: { type: 'string' },
          key: { type: ['string', 'null'], enum: [...FORM_FIELD_KEYS, null] },
          label: { type: 'string' },
        },
        required: ['ref', 'key'],
      },
    },
    saetze: {
      type: 'object',
      properties: Object.fromEntries(SAETZE_KEYS.map((k) => [k, { type: ['number', 'null'] }])),
    },
  },
  required: ['zuordnung', 'saetze'],
};

/** Rates the form stated, validated one by one; a value out of bounds counts as missing. */
export function saetzeAusAntwort(roh: Record<string, number | null>): {
  saetze: Partial<ReisekostenSaetze>;
  fehlen: string[];
} {
  const saetze: Partial<ReisekostenSaetze> = {};
  const fehlen: string[] = [];
  const shape = reisekostenSaetzeSchema.shape;
  for (const key of SAETZE_KEYS) {
    const wert = roh[key];
    const parsed = wert === null || wert === undefined ? null : shape[key].safeParse(wert);
    if (parsed?.success) {
      (saetze as Record<string, unknown>)[key] = parsed.data;
    } else if (key !== 'kmObergrenze') {
      fehlen.push(key);
    }
  }
  return { saetze, fehlen };
}

/** Find the fields, match them and read the rates. Throws `FormularNichtLesbarError`. */
export async function analysiereFormular(
  bytes: Buffer,
  art: 'pdf' | 'xlsx',
  standard: ReisekostenSaetze
): Promise<FormularAnalyse> {
  const k = await leseKandidaten(bytes, art);
  const result = await aiObject({
    lane: 'reisekosten_formular',
    system: SYSTEM,
    prompt: zuordnungsPrompt(k),
    toolName: 'formular_einrichten',
    toolDescription: 'Melde die Zuordnung der Felder und die Sätze des Formulars.',
    schema: TOOL_SCHEMA,
    validate: (input) => fromZod(antwortSchema, input),
    maxOutputTokens: 4000,
    label: 'reisekosten:formular',
  });
  if (!result.ok) {
    log.warn(`Formular-Analyse fehlgeschlagen: ${result.error}`);
    throw new FormularNichtLesbarError(
      'Das Formular konnte gerade nicht ausgewertet werden. Bitte später erneut hochladen.'
    );
  }

  const felder = zuordnungAnwenden(k, result.data.zuordnung);
  const { saetze, fehlen } = saetzeAusAntwort(result.data.saetze);
  const vollstaendig =
    Object.keys(saetze).length > 0
      ? reisekostenSaetzeSchema.parse({ ...standard, kmObergrenze: null, ...saetze })
      : null;
  return { art: k.art, fuellart: k.fuellart, felder, saetze: vollstaendig, saetzeFehlen: fehlen };
}

const ZELLE = /^[A-Z]{1,3}[1-9]\d{0,5}$/;

/** Apply the model's matching to the candidates; unknown refs are dropped. */
export function zuordnungAnwenden(
  k: Pick<Kandidaten, 'fuellart' | 'felder'>,
  zuordnung: z.infer<typeof antwortSchema>['zuordnung']
): GespeichertesFeld[] {
  if (k.fuellart === 'zellen') {
    const zellen = new Map<string, GespeichertesFeld>();
    for (const z of zuordnung) {
      const ref = z.ref.trim().toUpperCase();
      if (!z.key || !ZELLE.test(ref) || zellen.has(ref)) continue;
      zellen.set(ref, { ref, label: z.label?.trim() || ref, key: z.key });
    }
    return [...zellen.values()].slice(0, MAX_FELDER);
  }
  const keyByRef = new Map(zuordnung.map((z) => [z.ref, z.key]));
  return k.felder.map((f) => ({ ...f, key: keyByRef.get(f.ref) ?? null }));
}
