/**
 * Reisekostenabrechnung im Chat: rechnen, prüfen und auf Wunsch das PDF bauen.
 *
 * Alle Beträge kommen aus dem deterministischen Kern
 * (`@gruenerator/shared/reisekosten`), denselben Funktionen, die der Wizard
 * nutzt. Das Modell liefert nur die Angaben; eine Summe, die es selbst
 * ausrechnet, landet nirgends.
 *
 * Die Eingabe ist bewusst flacher als `ReisekostenState`: jedes Feld ist
 * optional, und die Pflicht-Booleans des Zustands (`belegVorhanden`,
 * `routenplanerVorhanden`) stehen auf `false`, bis das Modell sie belegt. Was
 * fehlt, meldet `validateReisekosten` als Befund zurück — das ist die Rückfrage-
 * liste für den nächsten Turn.
 *
 * Die Datei läuft über die Rechenkarte (`computedResult` + `compute`-Event),
 * wie bei `fill_pdf_form`. Welche, sagt die Person (`format`): das ausgefüllte
 * Excel-Formular des Landesverbands (nur wenn die Vorlage im internen Checkout
 * liegt) oder die PDF-Aufstellung. Ohne `format` entsteht keine Datei, das
 * Werkzeug lässt erst fragen — das Modell wählt nicht für die Person.
 *
 * Die abrechenbaren Veranstaltungen (Bund und alle Landesverbände,
 * `abrechenbareVeranstaltungen`) stehen in der Beschreibung mit Ort und Datum;
 * `veranstaltung` füllt Anlass, Ziel und Funktion, wenn das Modell sie nicht
 * selbst nennt. Die Beschreibung entsteht ohne die Person; eine Veranstaltung
 * eines anderen Landesverbands als ihrer Gliederung verwirft `execute`.
 *
 * Was die Person einmal unter Einstellungen → Reisekosten hinterlegt hat
 * (Funktion, Wahl/Beschluss, Anschrift, Telefon), trägt das Werkzeug selbst ein.
 * Die IBAN liegt nur im Browser und bleibt im Chat leer.
 *
 * Eine bestätigte Abrechnung (`pdfErstellen`) wird gespeichert und steht danach
 * unter /reisekosten wie eine im Web-Assistenten angelegte. Ein späterer Turn
 * desselben Chats bearbeitet sie weiter (`thread_id`), ein anderer Chat nennt
 * sie über `abrechnung`; `reisekosten_abrechnungen` listet und liest sie.
 */
import {
  type Finding,
  type ReisekostenState,
  fahrzeugTypSchema,
  uebernachtungModusSchema,
} from '@gruenerator/contracts';
import {
  VERANSTALTUNGEN,
  computeReisekosten,
  emptyReisekostenState,
  validateReisekosten,
  abrechenbareVeranstaltungen,
  zeitraumText,
} from '@gruenerator/shared/reisekosten';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import {
  abrechnungOfThread,
  buildAbrechnungSlug,
  createAbrechnung,
  getAbrechnung,
  listAbrechnungen,
  updateAbrechnung,
} from '../../../services/reisekosten/abrechnungService.js';
import { fuelleVorgabe } from '../../../services/reisekosten/formularFuellen.js';
import { getFormularXlsx } from '../../../services/reisekosten/formularService.js';
import { getReisekostenProfil } from '../../../services/reisekosten/profilService.js';
import {
  aktiveVorgabe,
  type AktiveVorgabe,
} from '../../../services/reisekosten/vorgabenService.js';
import { deliverableContactOf } from '../../../services/user/accountContact.js';
import { createLogger } from '../../../utils/logger.js';
import { buildReisekostenPdf } from '../../reisekosten/pdfBuilder.js';
import { buildReisekostenXlsx, type TatsaechlicheReise } from '../../reisekosten/xlsxBuilder.js';
import { DENIED_PREFIX } from '../services/agenticLoop/types.js';
import { getThreadAttachments } from '../services/attachmentPersistenceService.js';
import { persistComputeAssets } from '../services/computeAssetStorage.js';
import { extractTextContent } from '../services/messageHelpers.js';
import { getRecentToolSteps } from '../services/threadPersistenceService.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { ReisekostenAbrechnungRow } from '../../../database/schema/reisekosten.js';
import type { SSEWriter } from '../services/sseHelpers.js';

const log = createLogger('ReisekostenTool');

const EUR = (n: number) =>
  `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

export interface ReisekostenToolCtx {
  state: ChatGraphState;
  sse: SSEWriter;
}

const [ersteId, ...weitereIds] = VERANSTALTUNGEN.map((v) => v.id);

/** One line per event that can be claimed today: id | Anlass | Datum | Ort. */
function veranstaltungenText(heute: Date): string {
  return abrechenbareVeranstaltungen(heute)
    .map((v) => [v.id, v.anlass, zeitraumText(v), v.ziel].filter(Boolean).join(' | '))
    .join('\n');
}

/**
 * Is `id` an event the person's Gliederung can claim? Federal events always;
 * a Landesverband's only for that Landesverband (no Gliederung chosen = NRW,
 * as before the choice existed; `bund` = federal ones only).
 */
export function veranstaltungPasst(id: string | undefined, gliederungName: string | null): boolean {
  const event = VERANSTALTUNGEN.find((v) => v.id === id);
  if (!event?.landesverband) return true;
  return event.landesverband === (gliederungName ?? 'Nordrhein-Westfalen');
}

/**
 * The form counts from the front door, so a time only the person knows. Live
 * test 13.12.2026: without this the model filled 08:00 and the event's end
 * plus a guess, and the claim would have been signed with made-up times.
 */
const ZEIT_REGEL = (was: string) =>
  `${was}: nur, was die Person dazu gesagt hat oder was in ihrem hochgeladenen Ticket steht ` +
  '(Abfahrt am Wohnort bzw. Ankunft dort), sonst weglassen. Format YYYY-MM-DDTHH:mm. ' +
  'Nennt die Person nur einen Wochentag, schreib ihn ab statt ein ' +
  'Datum auszurechnen („Mittwoch" oder „Mittwoch 07:30"), das Werkzeug setzt das Datum an der ' +
  'Veranstaltung. Uhrzeit nur, wenn die Person oder das Ticket sie nennt — ohne Uhrzeit nur Tag bzw. ' +
  'YYYY-MM-DD (nie 00:00 als Platzhalter), das Werkzeug fragt dann nach.';

/** Indexed like `Date#getUTCDay()`. */
const WOCHENTAGE = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
] as const;

/**
 * The calendar day of `tag` nearest to `iso` (YYYY-MM-DD) in direction `richtung`,
 * `iso` itself included: the Wednesday before an event, the Sunday after it.
 */
function tagRelativZu(iso: string, tag: (typeof WOCHENTAGE)[number], richtung: -1 | 1): string {
  const [y, m, d] = iso.split('-').map(Number);
  const day = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
  while (WOCHENTAGE[day.getUTCDay()] !== tag) day.setUTCDate(day.getUTCDate() + richtung);
  return day.toISOString().slice(0, 10);
}

const WOCHENTAG_ANGABE = new RegExp(
  `^(${WOCHENTAGE.join('|')})\\b[,\\s]*(?:(?:um\\s*)?(\\d{1,2})[:.](\\d{2}))?(?:\\s*Uhr)?$`,
  'i'
);

/**
 * „Mittwoch 07:30" next to an event → `2026-12-02T07:30`; anything else stays
 * as it is. `richtung` -1 looks back from the event's first day, 1 forward
 * from its last.
 */
function wochentagAuflösen(wert: string, bezug: string, richtung: -1 | 1): string {
  const m = WOCHENTAG_ANGABE.exec(wert.trim());
  if (!m?.[1]) return wert;
  const name = m[1].toLowerCase();
  const tag = WOCHENTAGE.find((t) => t.toLowerCase() === name);
  if (!tag) return wert;
  const datum = tagRelativZu(bezug, tag, richtung);
  return m[2] && m[3] ? `${datum}T${m[2].padStart(2, '0')}:${m[3]}` : datum;
}
const NUR_DATUM = /^\d{4}-\d{2}-\d{2}$/;
const DEUTSCHES_DATUM = new RegExp(
  `^(?:(?:${WOCHENTAGE.join('|')})\\b[,\\s]*)?(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})` +
    `(?:[,\\s]*(?:um\\s*)?(\\d{1,2})[:.](\\d{2}))?(?:\\s*Uhr)?$`,
  'i'
);

/**
 * „Mittwoch 02.12.2026 09:58" → `2026-12-02T09:58`; anything else stays. Live
 * test 14.12.2026: the model copied the dates like that from its own answer,
 * and the unread value cascaded into „Datum fehlt", a missed 3-month deadline
 * and „no overnight stay".
 */
function deutschesDatum(wert: string): string {
  const m = DEUTSCHES_DATUM.exec(wert.trim());
  if (!m) return wert;
  const [, d, mo, y, h, mi] = m;
  const datum = `${y}-${mo?.padStart(2, '0')}-${d?.padStart(2, '0')}`;
  return h && mi ? `${datum}T${h.padStart(2, '0')}:${mi}` : datum;
}

/**
 * What the person answered on question and approval cards. These answers are
 * tool results, not user messages. The current turn's are in the state, earlier
 * ones in the persisted steps. The question counts too: the answer to
 * "Offiziell ab Freitag?" is just "Ja".
 */
async function kartenAntworten(state: ChatGraphState): Promise<string[]> {
  const antworten = [...(state.cardAnswers ?? [])];
  if (!state.threadId) return antworten;
  try {
    for (const step of await getRecentToolSteps(state.threadId, ALLE_SCHRITTE)) {
      const { answer, error } = step.result;
      if (step.toolName === 'ask_human' && typeof answer === 'string') {
        antworten.push(`${String(step.args.question ?? '')}\n${answer}`);
      } else if (typeof error === 'string' && error.startsWith(DENIED_PREFIX)) {
        antworten.push(error);
      }
    }
  } catch (err) {
    log.warn('[reisekosten] Frühere Antworten des Threads nicht lesbar', err);
  }
  return antworten;
}
const ALLE_SCHRITTE = 100;

/**
 * What the person typed or uploaded in this thread, lowercased; null without
 * user turns (MCP, tests). Uploads count: a train ticket names departure and
 * arrival, and live test 14.12.2026 asked for 09:58/23:20 that stood in it.
 * Earlier uploads are read from the thread, not from `state.threadAttachments`:
 * that list holds only the 5 newest rows, and four DB PDFs make nine (each
 * with a table CSV) — the outbound ticket was gone by the second turn.
 */
async function personText(state: ChatGraphState): Promise<string | null> {
  const turns = (state.messages ?? [])
    .filter((m) => m.role === 'user')
    .map((m) => extractTextContent(m.content));
  if (!turns.length) return null;
  let frueher = state.threadAttachments ?? [];
  if (state.threadId) {
    try {
      frueher = await getThreadAttachments(state.threadId, ALLE_ANHAENGE);
    } catch (err) {
      log.warn('[reisekosten] Anhänge des Threads nicht lesbar', err);
    }
  }
  const belege = [state.attachmentContext ?? '', ...frueher.map((a) => a.extractedText ?? '')];
  return [...turns, ...(await kartenAntworten(state)), ...belege].join('\n').toLowerCase();
}
const ALLE_ANHAENGE = 50;

const MONATE = [
  'jan',
  'feb',
  'mär',
  'apr',
  'mai',
  'jun',
  'jul',
  'aug',
  'sep',
  'okt',
  'nov',
  'dez',
] as const;

/** The person named this day: by weekday („sonntag") or by date („6.12.", „6. dez"). */
function tagGenannt(iso: string, text: string): boolean {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const tag = WOCHENTAGE[new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay()];
  if (tag && text.includes(tag.toLowerCase())) return true;
  const monat = MONATE[(m ?? 1) - 1] ?? '';
  return new RegExp(`(?<!\\d)0?${d}\\.\\s*(?:0?${m}(?!\\d)|${monat})`).test(text);
}

/** The person named this time: „7:30", „7.30", „19 uhr", „um 7". */
function zeitGenannt(hh: string, mm: string, text: string): boolean {
  const h = Number(hh);
  if (new RegExp(`(?<!\\d)0?${h}[:.]${mm}(?!\\d)`).test(text)) return true;
  return mm === '00' && new RegExp(`(?<!\\d)0?${h}\\s*uhr|\\bum\\s+0?${h}(?![\\d:.])`).test(text);
}

/**
 * Only what the person said goes on a form they sign. Live tests 13.12.2026:
 * the model added a return „Freitag" nobody had mentioned (2 of 3 runs) and
 * times like 08:00/18:00. A date or time the person never named is dropped
 * here, so the tool asks for it instead. Without user turns nothing is checked.
 */
function nurGenanntes(state: ReisekostenState, text: string | null): Finding[] {
  if (text === null) return [];
  const out: Finding[] = [];
  for (const [key, was] of [
    ['reisebeginn', 'Reisebeginn'],
    ['rueckkehr', 'Rückkehr'],
  ] as const) {
    const wert = state.reise[key];
    const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/.exec(wert);
    if (!m?.[1]) continue;
    const field = `reise.${key}`;
    if (!tagGenannt(m[1], text)) {
      state.reise[key] = '';
      out.push({
        level: 'error',
        field,
        message:
          `${was} ${datumMitWochentag(m[1]).split(' (')[0]} steht weder in einer Nachricht noch in einem Beleg und ` +
          'wurde nicht übernommen – nach Tag und Uhrzeit fragen.',
      });
    } else if (m[2] && m[3] && !zeitGenannt(m[2], m[3], text)) {
      state.reise[key] = m[1];
    }
  }
  return out;
}

/**
 * `2026-12-02T07:30` → „Mittwoch, 02.12.2026, 07:30 Uhr". The weekday goes back
 * to the model so it can check „Mittwoch angereist" against the date it sent:
 * live test 13.12.2026 resolved that Wednesday to Thursday 03.12.
 */
export function datumMitWochentag(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return '';
  const [, y, mo, d, h, mi] = m;
  const tag = WOCHENTAGE[new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d))).getUTCDay()];
  const datum = `${tag}, ${d}.${mo}.${y}`;
  return h && mi ? `${datum}, ${h}:${mi} Uhr` : `${datum} (Uhrzeit fehlt)`;
}

const betrag = z.number().describe('Betrag in Euro');
const beleg = z.boolean().optional().describe('true = Originalbeleg liegt vor');

export const reisekostenToolInputSchema = z.object({
  veranstaltung: z
    .enum([ersteId ?? 'laenderrat', ...weitereIds])
    .optional()
    .describe('Bekannte Veranstaltung: füllt Anlass, Ziel und Funktion, sofern nicht angegeben'),
  stammdaten: z
    .object({
      name: z.string(),
      funktion: z.string(),
      strasse: z.string().describe('Nur der Straßenname, ohne Hausnummer'),
      hausnr: z.string(),
      plz: z.string(),
      ort: z.string(),
      email: z.string(),
      telefon: z.string(),
      iban: z
        .string()
        .describe('Nur wenn die Person sie selbst nennt; sonst weglassen (handschriftlich)'),
      bic: z.string(),
      wahlBeschlussVom: z.string().describe('Formularfeld „Wahl/Beschluss vom“'),
    })
    .partial()
    .optional(),
  reise: z
    .object({
      anlass: z.string(),
      ziel: z.string().describe('Genaue Anschrift'),
      reisebeginn: z.string().describe(ZEIT_REGEL('Verlassen der Wohnung')),
      rueckkehr: z.string().describe(ZEIT_REGEL('Erreichen der Wohnung')),
      offiziellAb: z
        .string()
        .describe(
          'Nur wenn die Person sagt, sie sei privat bzw. auf eigene Kosten früher angereist: ' +
            'der erste offizielle Tag (Wochentag oder YYYY-MM-DD). Reisebeginn bleibt die ' +
            'echte Abfahrt; Verpflegung und Hotel zählen erst ab diesem Tag.'
        ),
      offiziellBis: z
        .string()
        .describe(
          'Nur wenn die Person privat länger geblieben ist: der letzte offizielle Tag ' +
            '(Wochentag oder YYYY-MM-DD). Rückkehr bleibt die echte Heimkehr.'
        ),
    })
    .partial()
    .optional(),
  bahn: z.object({ betrag, belegVorhanden: beleg }).optional(),
  oepnv: z.object({ betrag, belegVorhanden: beleg }).optional(),
  kfz: z
    .object({
      km: z.number().describe('Kürzeste Strecke laut Routenplaner, Hin + Rück'),
      fahrzeug: fahrzeugTypSchema.optional(),
      routenplanerVorhanden: z.boolean().optional(),
      vorstandsbeschluss: z.boolean().optional().describe('Nötig für mehr als 500 km'),
    })
    .optional(),
  miete: z
    .object({ betrag, belegVorhanden: beleg, vorstandsbeschluss: z.boolean().optional() })
    .optional(),
  taxi: z.object({ betrag, begruendung: z.string().optional(), belegVorhanden: beleg }).optional(),
  sonstiges: z.object({ betrag, beschreibung: z.string().optional() }).optional(),
  verpflegungAbzuege: z
    .array(
      z.object({
        datum: z
          .string()
          .describe('YYYY-MM-DD oder nur der Wochentag („Samstag"), das Werkzeug setzt das Datum'),
        fruehstueck: z.boolean().optional(),
        mittagessen: z.boolean().optional(),
        abendessen: z.boolean().optional(),
      })
    )
    .optional()
    .describe(
      'Gestellte, nicht selbst bezahlte Mahlzeiten je Tag. Hotelfrühstück gibt es erst am ' +
        'Morgen nach der ersten Nacht, also nie am Anreisetag.'
    ),
  uebernachtung: z
    .object({
      modus: uebernachtungModusSchema.describe(
        'lv_bezahlt = Verband zahlt direkt, beleg = Hotelrechnung, pauschal = 20 €/Nacht privat'
      ),
      betrag: z.number().optional(),
      naechte: z.number().optional(),
      fruehstueckInklusive: z
        .boolean()
        .optional()
        .describe(
          'Frühstück war im Preis bzw. jeden Morgen dabei. Das Werkzeug zieht es für jeden ' +
            'Morgen nach einer Nacht ab; dafür keine Frühstücks-Einträge in verpflegungAbzuege.'
        ),
    })
    .optional(),
  spende: z.number().optional().describe('Freiwillige Spende, wird von der Auszahlung abgezogen'),
  abrechnung: z
    .string()
    .optional()
    .describe(
      'Nur zum Ändern einer gespeicherten Abrechnung aus einem anderen Chat: ihr slug aus ' +
        'reisekosten_abrechnungen. Dann ALLE Angaben übergeben, geänderte wie unveränderte.'
    ),
  pdfErstellen: z
    .boolean()
    .describe(
      'true erst, wenn die Person die Aufstellung bestätigt hat: erstellt die Datei und ' +
        'speichert die Abrechnung unter Reisekosten'
    ),
  format: z
    .enum(['formular', 'excel', 'pdf'])
    .optional()
    .describe(
      'Welche Datei die Person will: "formular" = das ausgefüllte Formular ihrer Gliederung ' +
        '(Excel oder PDF, je nachdem, was hinterlegt ist; "excel" heißt dasselbe), ' +
        '"pdf" = eine Aufstellung zum Ausdrucken. Nur setzen, was die Person gesagt hat – ' +
        'nie selbst wählen.'
    ),
});

export type ReisekostenToolInput = z.infer<typeof reisekostenToolInputSchema>;

/** Drops keys the model sent as undefined so a spread keeps the blank default. */
function definedOnly<T extends object>(
  o: T | undefined
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

/** „Villestr. 6" → Straße „Villestr.", Nr. „6" (also „12a", „3-5"). */
const HAUSNR_AM_ENDE = /^(.*\S)\s+(\d+\s?[a-zA-Z]?(?:\s?[-/]\s?\d+[a-zA-Z]?)?)$/;

/**
 * The model often sends the street with its number; the form has two fields.
 * Live test 13.12.2026: „Villestr. 6" came back as „Hausnummer fehlt" in
 * every other run.
 */
function splitHausnummer(stammdaten: ReisekostenState['stammdaten']): void {
  if (stammdaten.hausnr.trim()) return;
  const m = HAUSNR_AM_ENDE.exec(stammdaten.strasse.trim());
  if (!m?.[1] || !m[2]) return;
  stammdaten.strasse = m[1];
  stammdaten.hausnr = m[2];
}

/**
 * Turns „Mittwoch angereist" into a date next to the event. Live test
 * 13.12.2026: left to the model, that Wednesday became Thursday 03.12. in two
 * of three runs and Wednesday 09.12. (the one before today) in another, even
 * with a weekday calendar in the description.
 */
function datesFromWeekdays(
  reise: ReisekostenState['reise'],
  event: (typeof VERANSTALTUNGEN)[number] | undefined
): ReisekostenState['reise'] {
  const beginn = deutschesDatum(reise.reisebeginn);
  const rueckkehr = deutschesDatum(reise.rueckkehr);
  if (!event?.beginn) return { ...reise, reisebeginn: beginn, rueckkehr };
  return {
    ...reise,
    reisebeginn: wochentagAuflösen(beginn, event.beginn.slice(0, 10), -1),
    rueckkehr: wochentagAuflösen(rueckkehr, (event.ende ?? event.beginn).slice(0, 10), 1),
  };
}

/** Calendar days from the start date to the return date; empty unless both are dates. */
function reisetage(reise: ReisekostenState['reise']): string[] {
  const von = /^\d{4}-\d{2}-\d{2}/.exec(reise.reisebeginn)?.[0];
  const bis = /^\d{4}-\d{2}-\d{2}/.exec(reise.rueckkehr)?.[0];
  if (!von || !bis || bis < von) return [];
  const tage: string[] = [];
  for (const d = new Date(`${von}T00:00:00Z`); tage.length < 60; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    tage.push(iso);
    if (iso === bis) break;
  }
  return tage;
}

/**
 * Meals by weekday onto the trip's dates, plus the hotel breakfast on every
 * morning after a night. Live test 14.12.2026: for „Samstag und Sonntag
 * Mittagessen, Frühstück jeden Morgen" the model sent lunch on Friday and
 * Saturday and no breakfast at all — 19,60 € too much.
 */
function mahlzeitenAuflösen(
  abzuege: ReisekostenState['verpflegungAbzuege'],
  tage: string[],
  fruehstueckNaechte: number | null
): ReisekostenState['verpflegungAbzuege'] {
  const byDatum = new Map<string, ReisekostenState['verpflegungAbzuege'][number]>();
  const übrig: ReisekostenState['verpflegungAbzuege'] = [];
  for (const a of abzuege) {
    const name = a.datum.trim().toLowerCase();
    const datum = WOCHENTAGE.some((t) => t.toLowerCase() === name)
      ? tage.find((t) => WOCHENTAGE[new Date(`${t}T00:00:00Z`).getUTCDay()]?.toLowerCase() === name)
      : a.datum;
    if (!datum) {
      übrig.push(a);
      continue;
    }
    const prev = byDatum.get(datum);
    byDatum.set(datum, {
      datum,
      fruehstueck: a.fruehstueck || (prev?.fruehstueck ?? false),
      mittagessen: a.mittagessen || (prev?.mittagessen ?? false),
      abendessen: a.abendessen || (prev?.abendessen ?? false),
    });
  }
  if (fruehstueckNaechte !== null) {
    for (const datum of tage.slice(1, 1 + fruehstueckNaechte)) {
      const prev = byDatum.get(datum);
      byDatum.set(datum, {
        datum,
        fruehstueck: true,
        mittagessen: prev?.mittagessen ?? false,
        abendessen: prev?.abendessen ?? false,
      });
    }
  }
  return [...[...byDatum.values()].sort((a, b) => a.datum.localeCompare(b.datum)), ...übrig];
}

export function toReisekostenState(input: ReisekostenToolInput): ReisekostenState {
  const base = emptyReisekostenState();
  const event = VERANSTALTUNGEN.find((v) => v.id === input.veranstaltung);
  const fromEvent = event ? { anlass: event.anlass, ziel: event.ziel } : {};
  const stammdaten = {
    ...base.stammdaten,
    ...(event && { funktion: event.funktion }),
    ...definedOnly(input.stammdaten),
  };
  splitHausnummer(stammdaten);
  // The official period is not part of the claim's trip: see abrechnungszeitraum.
  const { offiziellAb: _ab, offiziellBis: _bis, ...reiseAngaben } = input.reise ?? {};
  const reise = datesFromWeekdays(
    {
      ...base.reise,
      ...definedOnly(fromEvent),
      ...definedOnly(reiseAngaben),
    },
    event
  );
  const tage = reisetage(reise);
  const u = input.uebernachtung;
  return {
    ...base,
    stammdaten,
    reise,
    fahrt: {
      bahn: input.bahn
        ? { betrag: input.bahn.betrag, belegVorhanden: input.bahn.belegVorhanden === true }
        : null,
      oepnv: input.oepnv
        ? { betrag: input.oepnv.betrag, belegVorhanden: input.oepnv.belegVorhanden === true }
        : null,
      kfz: input.kfz
        ? {
            km: input.kfz.km,
            fahrzeug: input.kfz.fahrzeug ?? 'pkw',
            routenplanerVorhanden: input.kfz.routenplanerVorhanden === true,
            dbFlexpreis: null,
            vorstandsbeschluss: input.kfz.vorstandsbeschluss === true,
          }
        : null,
      miete: input.miete
        ? {
            betrag: input.miete.betrag,
            dbFlexpreis: null,
            belegVorhanden: input.miete.belegVorhanden === true,
            vorstandsbeschluss: input.miete.vorstandsbeschluss === true,
          }
        : null,
      taxi: input.taxi
        ? {
            betrag: input.taxi.betrag,
            begruendung: input.taxi.begruendung ?? '',
            belegVorhanden: input.taxi.belegVorhanden === true,
          }
        : null,
      sonstiges: input.sonstiges
        ? { betrag: input.sonstiges.betrag, beschreibung: input.sonstiges.beschreibung ?? '' }
        : null,
    },
    verpflegungAbzuege: mahlzeitenAuflösen(
      (input.verpflegungAbzuege ?? []).map((a) => ({
        datum: a.datum,
        fruehstueck: a.fruehstueck === true,
        mittagessen: a.mittagessen === true,
        abendessen: a.abendessen === true,
      })),
      tage,
      u?.fruehstueckInklusive ? (u.naechte ?? Math.max(tage.length - 1, 0)) : null
    ),
    uebernachtung: input.uebernachtung
      ? {
          modus: input.uebernachtung.modus,
          betrag: input.uebernachtung.betrag ?? null,
          naechte: input.uebernachtung.naechte ?? null,
        }
      : null,
    spende: input.spende ?? 0,
  };
}

/**
 * Was der Grünerator schon weiß, fragt der Chat nicht ab: Name und E-Mail aus
 * dem Konto, Funktion, Wahl/Beschluss, Anschrift und Telefon aus Einstellungen →
 * Reisekosten. Was das Modell selbst nennt, hat Vorrang.
 */
async function fillFromAccount(state: ReisekostenState, userId: string | null): Promise<void> {
  if (!userId) return;
  const s = state.stammdaten;
  const [konto, profil] = await Promise.all([
    s.name.trim() && s.email.trim()
      ? null
      : deliverableContactOf(userId).catch((err: unknown) => {
          log.warn('[reisekosten] Kontakt aus dem Konto nicht lesbar', err);
          return null;
        }),
    getReisekostenProfil(userId).catch((err: unknown) => {
      log.warn('[reisekosten] Profil nicht lesbar', err);
      return null;
    }),
  ]);
  if (konto) {
    if (!s.name.trim()) s.name = `${konto.nameGiven} ${konto.nameFamily}`.trim();
    if (!s.email.trim()) s.email = konto.email;
  }
  if (!profil) return;
  if (!s.funktion?.trim() && profil.funktion) s.funktion = profil.funktion;
  if (!s.wahlBeschlussVom?.trim() && profil.wahlBeschlussVom) {
    s.wahlBeschlussVom = profil.wahlBeschlussVom;
  }
  if (!s.telefon?.trim() && profil.telefon) s.telefon = profil.telefon;
  // Die Anschrift nur als Ganzes: eine genannte Straße mit der Hausnummer aus
  // dem Profil wäre eine Adresse, die es nicht gibt.
  if (![s.strasse, s.hausnr, s.plz, s.ort].some((v) => v.trim())) {
    s.strasse = profil.strasse;
    s.hausnr = profil.hausnr;
    s.plz = profil.plz;
    s.ort = profil.ort;
  }
}

/** Where the person opens a saved Abrechnung in the web app. */
export const abrechnungLink = (row: ReisekostenAbrechnungRow) =>
  `/reisekosten/${buildAbrechnungSlug(row.titel, row.slug_suffix)}`;

/**
 * The saved Abrechnung this call continues: the one named by `abrechnung`, else
 * the one this chat made before. `false` = named but not found.
 */
async function gespeicherteAbrechnung(
  userId: string | null,
  threadId: string | null | undefined,
  name: string | undefined
): Promise<ReisekostenAbrechnungRow | null | false> {
  if (!userId) return null;
  if (name?.trim()) return (await getAbrechnung(userId, name.trim())) ?? false;
  return threadId ? abrechnungOfThread(userId, threadId) : null;
}

/**
 * A saved Abrechnung counts as said: its days and times were confirmed when it
 * was made, and editing it in a new chat must not drop them again.
 */
function gespeicherterText(row: ReisekostenAbrechnungRow | null | false): string {
  if (!row) return '';
  const r = row.state.reise;
  return [
    datumMitWochentag(r.reisebeginn),
    datumMitWochentag(r.rueckkehr),
    row.state.anmerkungen ?? '',
  ]
    .join('\n')
    .toLowerCase();
}

/** The claim as saved: the official part, with the real trip noted for whoever checks it. */
function zumSpeichern(
  claim: ReisekostenState,
  tatsaechlich: Abrechnung['tatsaechlich'],
  vorher: ReisekostenAbrechnungRow | null
): ReisekostenState {
  const notiz = tatsaechlich
    ? `Tatsächliche Reise: ${datumMitWochentag(tatsaechlich.reisebeginn)} bis ` +
      `${datumMitWochentag(tatsaechlich.rueckkehr)}; abgerechnet ist nur der offizielle Teil.`
    : '';
  const alt = (vorher?.state.anmerkungen ?? '').replace(/^Tatsächliche Reise: .*$/m, '').trim();
  const anmerkungen = [notiz, alt].filter(Boolean).join('\n\n');
  return { ...claim, ...(anmerkungen && { anmerkungen }) };
}

async function speichern(
  userId: string,
  threadId: string | null | undefined,
  state: ReisekostenState,
  vorher: ReisekostenAbrechnungRow | null
): Promise<{ row: ReisekostenAbrechnungRow; neu: boolean }> {
  if (vorher) {
    const row = await updateAbrechnung(userId, vorher.id, { state });
    if (row) return { row, neu: false };
  }
  try {
    return { row: await createAbrechnung(userId, state, threadId ?? null), neu: true };
  } catch (err) {
    // A chat that is not (yet) a stored thread: keep the claim, lose the link.
    if (!threadId) throw err;
    log.warn('[reisekosten] ohne Chat-Bezug gespeichert', err);
    return { row: await createAbrechnung(userId, state, null), neu: true };
  }
}

/**
 * Eine fehlende IBAN ist im Chat kein Fehler: wer sie nicht in den Verlauf
 * schreiben will, trägt sie auf dem Ausdruck von Hand ein.
 */
function chatFindings(
  state: ReisekostenState,
  now: Date,
  veranstaltung: string | undefined,
  verworfen: Finding[] = []
): Finding[] {
  const ersetzt = new Set(verworfen.map((f) => f.field));
  const findings = [
    ...verworfen,
    ...validateReisekosten(state, now).filter(
      (f) => f.field !== 'stammdaten.iban' && !ersetzt.has(f.field)
    ),
  ];
  if (!state.stammdaten.iban.trim()) {
    findings.push({
      level: 'info',
      field: 'stammdaten.iban',
      message: 'Keine IBAN angegeben – bitte auf dem Ausdruck handschriftlich eintragen.',
    });
  }
  if (!state.stammdaten.strasse.trim()) {
    findings.push({
      level: 'info',
      field: 'stammdaten.strasse',
      message:
        'Tipp für die Person: Anschrift und Funktion einmal unter Einstellungen → Reisen & Briefe ' +
        'hinterlegen, dann trägt der Chat sie in jede Abrechnung selbst ein.',
    });
  }
  if (NUR_DATUM.test(state.reise.reisebeginn)) {
    findings.push({
      level: 'error',
      field: 'reise.reisebeginn',
      message: 'Uhrzeit des Reisebeginns fehlt (Verlassen der Wohnung).',
    });
  }
  if (NUR_DATUM.test(state.reise.rueckkehr)) {
    findings.push({
      level: 'error',
      field: 'reise.rueckkehr',
      message: 'Uhrzeit der Rückkehr fehlt (Erreichen der Wohnung).',
    });
  }
  for (const [field, wert, was] of [
    ['reise.reisebeginn', state.reise.reisebeginn, 'Reisebeginn'],
    ['reise.rueckkehr', state.reise.rueckkehr, 'Rückkehr'],
  ] as const) {
    if (wert && !/^\d{4}-\d{2}-\d{2}/.test(wert)) {
      findings.push({ level: 'error', field, message: `${was}: Datum fehlt („${wert}").` });
    }
  }
  for (const a of state.verpflegungAbzuege) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.datum)) {
      findings.push({
        level: 'error',
        field: 'verpflegungAbzuege',
        message: `Mahlzeit „${a.datum}": Tag liegt nicht in der Reise – Datum prüfen.`,
      });
    }
  }
  findings.push(...passtZurVeranstaltung(state, veranstaltung));
  return findings;
}

/**
 * A trip to an event starts by its first day and ends no earlier than its last.
 * Live test 13.12.2026: „Mittwoch angereist" to the BDK (Fri 04.–Sun 06.12.)
 * came back as Wednesday 09.12. — the Wednesday before today, not before the
 * event — and the next turn moved the return to 13.12. to match.
 */
function passtZurVeranstaltung(state: ReisekostenState, id: string | undefined): Finding[] {
  const event = VERANSTALTUNGEN.find((v) => v.id === id);
  if (!event?.beginn) return [];
  const eventBeginn = event.beginn.slice(0, 10);
  const eventEnde = (event.ende ?? event.beginn).slice(0, 10);
  const out: Finding[] = [];
  const beginn = state.reise.reisebeginn.slice(0, 10);
  const rueckkehr = state.reise.rueckkehr.slice(0, 10);
  if (beginn && beginn > eventBeginn) {
    out.push({
      level: 'error',
      field: 'reise.reisebeginn',
      message:
        `Reisebeginn ${datumMitWochentag(beginn).split(' (')[0]} liegt nach dem Beginn der ` +
        `Veranstaltung (${datumMitWochentag(eventBeginn).split(' (')[0]}) – Datum prüfen.`,
    });
  }
  if (rueckkehr && rueckkehr < eventEnde) {
    out.push({
      level: 'error',
      field: 'reise.rueckkehr',
      message:
        `Rückkehr ${datumMitWochentag(rueckkehr).split(' (')[0]} liegt vor dem Ende der ` +
        `Veranstaltung (${datumMitWochentag(eventEnde).split(' (')[0]}) – Datum prüfen.`,
    });
  }
  return out;
}

/**
 * Posten, die kein Pflichtfeld sind und deshalb nie als Fehler auftauchen, ohne
 * die eine Abrechnung aber fast immer zu niedrig ist. Live-Test 13.12.2026: der
 * Chat fragte nur die Fehlerliste ab und nie nach Fahrt oder Hotel.
 */
function offeneFragen(state: ReisekostenState): string[] {
  const fragen: string[] = [];
  if (!Object.values(state.fahrt).some(Boolean)) {
    fragen.push(
      'Wie bist du gereist (Bahn, ÖPNV, Auto …) und was hat es gekostet bzw. wie viele km ' +
        'laut Routenplaner?'
    );
  }
  const tagBeginn = state.reise.reisebeginn.slice(0, 10);
  const tagRueckkehr = state.reise.rueckkehr.slice(0, 10);
  if (!state.uebernachtung && tagBeginn && tagRueckkehr && tagBeginn !== tagRueckkehr) {
    fragen.push(
      'Wie hast du übernachtet: Hotel mit Rechnung (Betrag), privat (20 € pro Nacht) oder hat ' +
        'der Verband das Hotel bezahlt? Gab es gestellte Mahlzeiten?'
    );
  }
  return fragen;
}

export interface Abrechnung {
  /** What is claimed: the official days, the hotel share of the official nights. */
  state: ReisekostenState;
  /** The real departure and return for the form's header, when they differ from `state`. */
  tatsaechlich: { reisebeginn: string; rueckkehr: string } | null;
  findings: Finding[];
}

const nachtAbstand = (von: string, bis: string) =>
  Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);

/**
 * A privately extended trip („am Mittwoch angereist, auf eigene Kosten, offiziell
 * ab Freitag"). The LV form has one Reisebeginn and no field for this, but its
 * Verpflegung columns and hotel amount are free inputs: the header keeps the
 * real door-to-door times (they match the ticket), the day columns and the hotel
 * cover only the official part. Only days the person named count — a model that
 * guesses „offiziell ab Freitag" from the event would cut a claim nobody cut.
 */
export function abrechnungszeitraum(
  state: ReisekostenState,
  reise: ReisekostenToolInput['reise'],
  text: string | null
): Abrechnung {
  const findings: Finding[] = [];
  const beginn = /^\d{4}-\d{2}-\d{2}/.exec(state.reise.reisebeginn)?.[0];
  const rueckkehr = /^\d{4}-\d{2}-\d{2}/.exec(state.reise.rueckkehr)?.[0];
  const auflösen = (wert: string | undefined, was: string, richtung: -1 | 1) => {
    if (!wert?.trim()) return null;
    const bezug = richtung === 1 ? beginn : rueckkehr;
    const iso = deutschesDatum(wert);
    const datum = (bezug ? wochentagAuflösen(iso, bezug, richtung) : iso).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) {
      findings.push({
        level: 'error',
        field: 'reise',
        message: `${was}: Datum fehlt („${wert}").`,
      });
      return null;
    }
    if (text !== null && !tagGenannt(datum, text)) {
      findings.push({
        level: 'error',
        field: 'reise',
        message:
          `${was} ${datumMitWochentag(datum).split(' (')[0]} hat die Person nicht genannt ` +
          'und wurde nicht übernommen – nachfragen, ob sie privat früher an- bzw. später abgereist ist.',
      });
      return null;
    }
    return datum;
  };
  const ab = auflösen(reise?.offiziellAb, 'Offiziell ab', 1);
  const bis = auflösen(reise?.offiziellBis, 'Offiziell bis', -1);
  if ((!ab || ab === beginn) && (!bis || bis === rueckkehr)) {
    return { state, tatsaechlich: null, findings };
  }
  if (!beginn || !rueckkehr) return { state, tatsaechlich: null, findings };
  const von = ab ?? beginn;
  const nach = bis ?? rueckkehr;
  if (von < beginn || nach > rueckkehr || von > nach) {
    findings.push({
      level: 'error',
      field: 'reise',
      message:
        `Offizieller Zeitraum ${datumMitWochentag(von).split(' (')[0]} – ` +
        `${datumMitWochentag(nach).split(' (')[0]} liegt nicht innerhalb der Reise – Tage prüfen.`,
    });
    return { state, tatsaechlich: null, findings };
  }

  const offizielleNaechte = nachtAbstand(von, nach);
  let uebernachtung = state.uebernachtung;
  const u = state.uebernachtung;
  if (u && u.modus !== 'lv_bezahlt') {
    const naechte = u.naechte ?? nachtAbstand(beginn, rueckkehr);
    if (naechte > offizielleNaechte) {
      if (u.modus === 'pauschal') {
        uebernachtung = { ...u, naechte: offizielleNaechte };
      } else if (u.betrag !== null) {
        const anteil = Math.round(((u.betrag * offizielleNaechte) / naechte) * 100) / 100;
        uebernachtung = { ...u, betrag: anteil };
        findings.push({
          level: 'info',
          field: 'uebernachtung',
          message:
            `Hotel anteilig: ${offizielleNaechte} von ${naechte} Nächten (${EUR(anteil)}), gleicher ` +
            'Preis je Nacht angenommen. Weist die Rechnung die Nächte einzeln aus, Betrag der ' +
            'offiziellen Nächte nennen.',
        });
      }
    }
  }
  const fahrt = Object.values(state.fahrt).some((f) => f !== null);
  findings.push({
    level: 'info',
    field: 'reise',
    message:
      `Abgerechnet wird ${datumMitWochentag(von).split(' (')[0]} bis ` +
      `${datumMitWochentag(nach).split(' (')[0]}; im Formular stehen die echten Abfahrts- und ` +
      'Rückkehrzeiten, die Verpflegungsspalten nur die offiziellen Tage.' +
      (fahrt
        ? ' Fahrtkosten: erstattet wird höchstens, was die Fahrt zum offiziellen Termin gekostet hätte.'
        : ''),
  });

  const zeit = (datum: string, echt: string, ersatz: string) =>
    echt.startsWith(datum) ? echt : `${datum}T${ersatz}`;
  return {
    state: {
      ...state,
      reise: {
        ...state.reise,
        reisebeginn: zeit(von, state.reise.reisebeginn, '00:00'),
        rueckkehr: zeit(nach, state.reise.rueckkehr, '23:59'),
      },
      uebernachtung,
    },
    tatsaechlich: { reisebeginn: state.reise.reisebeginn, rueckkehr: state.reise.rueckkehr },
    findings,
  };
}

const EINGEBAUT: AktiveVorgabe = { art: 'eingebaut', gliederung: null };

/** The person's Gliederung Vorgabe; a lookup failure falls back to NRW as before. */
async function vorgabeFuer(userId: string | null): Promise<AktiveVorgabe> {
  if (!userId) return EINGEBAUT;
  return aktiveVorgabe(userId).catch((err: unknown) => {
    log.warn('[reisekosten] Vorgabe der Gliederung nicht lesbar', err);
    return EINGEBAUT;
  });
}

/**
 * Put the rates the claim is computed with into `state`. A saved claim keeps
 * the ones it was made with — a later change of the Gliederung's rates must not
 * change what was already claimed; a new one takes the Gliederung's. Returns a
 * note when the Gliederung has no rates of its own yet.
 */
export function saetzeAnwenden(
  state: ReisekostenState,
  gespeichert: ReisekostenAbrechnungRow | null,
  vorgabe: AktiveVorgabe
): string | null {
  if (gespeichert) {
    if (gespeichert.state.saetze) state.saetze = gespeichert.state.saetze;
    if (gespeichert.state.gliederung) state.gliederung = gespeichert.state.gliederung;
    return null;
  }
  if (vorgabe.art !== 'vorgabe') return null;
  state.saetze = vorgabe.saetze;
  state.gliederung = vorgabe.gliederung;
  return vorgabe.saetzeStandard
    ? `Für ${vorgabe.name} sind noch keine Sätze hinterlegt; gerechnet ist mit den steuerfreien ` +
        'Pauschalen (0,30 €/km, 14/28 € Verpflegung). Die Sätze der Gliederung lassen sich in ' +
        'Einstellungen → Reisen & Briefe eintragen.'
    : null;
}

interface FormularWahl {
  /** How the model names it to the person. */
  label: string;
  endung: 'xlsx' | 'pdf';
  /** Appended to the download note. */
  hinweis: string;
  bauen: (state: ReisekostenState, tatsaechlich: TatsaechlicheReise) => Promise<Buffer>;
}

/**
 * The official form this claim can be filled into, or null: the built-in NRW
 * Excel for a claim on NRW rates, else the uploaded form of the claim's
 * Gliederung.
 */
async function formularFuer(
  state: ReisekostenState,
  vorgabe: AktiveVorgabe
): Promise<FormularWahl | null> {
  if (!state.saetze) {
    const template = await getFormularXlsx(state.rateKey);
    if (!template) return null;
    return {
      label: 'das Excel-Formular des Landesverbands NRW',
      endung: 'xlsx',
      hinweis: '',
      bauen: (s, tatsaechlich) =>
        Promise.resolve(buildReisekostenXlsx(s, template, new Date(), tatsaechlich)),
    };
  }
  if (vorgabe.art !== 'vorgabe' || !vorgabe.formular || vorgabe.gliederung !== state.gliederung) {
    return null;
  }
  const f = vorgabe.formular;
  const art = f.art === 'xlsx' ? 'Excel-Formular' : 'PDF-Formular';
  return {
    label: `das ${art} von ${vorgabe.name}`,
    endung: f.art,
    hinweis:
      '; automatisch zugeordnet (experimentell) – die Person soll die Felder vor dem Einreichen ' +
      'prüfen' +
      (f.art === 'pdf' ? '; die Aufstellung mit den Tagen hängt hinten an' : ''),
    bauen: async (s, tatsaechlich) => {
      const c = computeReisekosten(s);
      const aufstellung = f.art === 'pdf' ? await buildReisekostenPdf(s, tatsaechlich) : null;
      return fuelleVorgabe(f, s, c, new Date(), aufstellung);
    },
  };
}

export function makeReisekostenTool(ctx: ReisekostenToolCtx): Tool {
  return tool({
    description:
      'Reisekostenabrechnung nach den Sätzen der Gliederung der Person berechnen und prüfen ' +
      '(gewählt in Einstellungen → Reisen & Briefe; ohne Wahl Landesverband NRW, Formular ab ' +
      '1.7.2025). Übergib alle bekannten Angaben aus Gespräch und Belegen; fehlende ' +
      'Pflichtangaben kommen als Befund zurück. Mit pdfErstellen=true und dem format, das die ' +
      'Person gewählt hat, entsteht das ausgefüllte Formular der Gliederung oder eine ' +
      'PDF-Aufstellung zum Download, und die Abrechnung wird unter Reisekosten gespeichert; ' +
      'ein weiterer Aufruf im selben Chat ' +
      'aktualisiert sie. Funktion, Anschrift und Telefon aus den Einstellungen der Person trägt ' +
      'das Werkzeug selbst ein – nicht danach fragen, solange kein Befund sie verlangt.\n\n' +
      'Bekannte Veranstaltungen (id | Anlass | Datum | Ort):\n' +
      veranstaltungenText(new Date()),
    inputSchema: reisekostenToolInputSchema,
    execute: async (input) => {
      const userId = ctx.state.agentConfig?.userId ?? null;
      const vorgabe = await vorgabeFuer(userId);
      // The description lists every Landesverband's events; one of another
      // Landesverband than the person's is a wrong guess, not a prefill.
      const fremdeVeranstaltung = !veranstaltungPasst(
        input.veranstaltung,
        vorgabe.art === 'vorgabe' ? vorgabe.name : null
      );
      if (fremdeVeranstaltung) input = { ...input, veranstaltung: undefined };
      const state = toReisekostenState(input);
      const [, gespeichert] = await Promise.all([
        fillFromAccount(state, userId),
        gespeicherteAbrechnung(userId, ctx.state.threadId, input.abrechnung).catch(
          (err: unknown) => {
            log.warn('[reisekosten] gespeicherte Abrechnung nicht lesbar', err);
            return null;
          }
        ),
      ]);
      if (gespeichert === false) {
        return {
          error:
            `Keine gespeicherte Abrechnung „${input.abrechnung}". ` +
            'Mit reisekosten_abrechnungen die eigenen Abrechnungen auflisten.',
        };
      }
      const saetzeHinweis = saetzeAnwenden(state, gespeichert || null, vorgabe);
      const gesagt = await personText(ctx.state);
      const text = gesagt === null ? null : `${gesagt}\n${gespeicherterText(gespeichert)}`;
      const verworfen = nurGenanntes(state, text);
      const zeitraum = abrechnungszeitraum(state, input.reise, text);
      const findings = [
        ...chatFindings(state, new Date(), input.veranstaltung, verworfen),
        ...zeitraum.findings,
      ];
      const c = computeReisekosten(zeitraum.state);
      const fehler = findings.filter((f) => f.level === 'error').map((f) => f.message);
      const hinweise = findings.filter((f) => f.level !== 'error').map((f) => f.message);
      if (saetzeHinweis) hinweise.push(saetzeHinweis);
      if (fremdeVeranstaltung) {
        hinweise.push(
          'Die gewählte Veranstaltung gehört zu einem anderen Landesverband als der Gliederung ' +
            'der Person und ist nicht übernommen; Anlass und Ziel stehen so, wie sie sie genannt hat.'
        );
      }

      const rueckfragen = offeneFragen(state);
      const reise = {
        beginn: datumMitWochentag(state.reise.reisebeginn),
        rueckkehr: datumMitWochentag(state.reise.rueckkehr),
        ...(zeitraum.tatsaechlich && {
          abgerechnet:
            `${datumMitWochentag(zeitraum.state.reise.reisebeginn.slice(0, 10)).split(' (')[0]} – ` +
            datumMitWochentag(zeitraum.state.reise.rueckkehr.slice(0, 10)).split(' (')[0],
        }),
      };
      const aufstellung = {
        fahrtkosten: c.fahrtkosten,
        verpflegung: c.verpflegung,
        uebernachtung: c.uebernachtung.summe,
        gesamt: c.gesamt,
        spende: c.spende,
        auszahlung: c.auszahlung,
      };

      const formular = await formularFuer(state, vorgabe);
      const formatFrage = formular
        ? `frag, ob sie ${formular.label} ausgefüllt oder eine PDF-Aufstellung möchte`
        : null;

      if (!input.pdfErstellen) {
        return {
          ok: true,
          reise,
          aufstellung,
          ...(fehler.length > 0 && { fehler }),
          ...(rueckfragen.length > 0 && { rueckfragen }),
          ...(hinweise.length > 0 && { hinweise }),
          note:
            fehler.length > 0 || rueckfragen.length > 0
              ? 'Frag alles aus "fehler" und "rueckfragen" gebündelt in EINER Rückfrage ab und ' +
                'nenne dabei Reisebeginn und Rückkehr aus "reise" mit Wochentag, damit die Person ' +
                'die Tage prüfen kann.'
              : `Zeig die Aufstellung und lass sie bestätigen${formatFrage ? `; ${formatFrage}` : ''}. ` +
                'Erst danach mit pdfErstellen=true aufrufen.',
        };
      }

      if (fehler.length > 0) {
        return {
          error: 'Die Datei wurde NICHT erstellt – die Abrechnung ist noch unvollständig.',
          fehler,
          ...(hinweise.length > 0 && { hinweise }),
        };
      }

      // Without a form only the statement exists, so there is nothing to choose.
      const format = formular ? (input.format === 'excel' ? 'formular' : input.format) : 'pdf';
      if (!format) {
        return {
          ok: true,
          aufstellung,
          note:
            `Noch keine Datei erstellt: ${formatFrage}. Danach erneut mit pdfErstellen=true ` +
            'und format aufrufen.',
        };
      }

      if (!userId) return { error: 'Keine Sitzung — die Datei kann nicht gespeichert werden.' };

      const baseName = `reisekosten-${state.reise.rueckkehr.slice(0, 10) || 'abrechnung'}`;
      const endung = format === 'formular' && formular ? formular.endung : 'pdf';
      const fileName = `${baseName}.${endung}`;
      let bytes: Buffer;
      try {
        bytes =
          format === 'formular' && formular
            ? await formular.bauen(zeitraum.state, zeitraum.tatsaechlich)
            : await buildReisekostenPdf(zeitraum.state, zeitraum.tatsaechlich);
      } catch (err) {
        log.error(
          `[ReisekostenTool] ${format} failed: ${err instanceof Error ? err.message : err}`
        );
        return {
          error: `Die ${endung === 'xlsx' ? 'Excel-Datei' : 'PDF-Datei'} konnte nicht erstellt werden.`,
        };
      }
      const files = [{ name: fileName, b64: bytes.toString('base64') }];
      const payload = await persistComputeAssets(userId, {
        operation: 'Reisekostenabrechnung',
        entries: [
          { label: 'Fahrtkosten', value: EUR(c.fahrtkosten.summe) },
          { label: 'Verpflegung', value: EUR(c.verpflegung.summe) },
          { label: 'Übernachtung', value: EUR(c.uebernachtung.summe) },
          { label: 'Gesamt', value: EUR(c.gesamt) },
          { label: 'Auszahlung', value: EUR(c.auszahlung) },
        ],
        summary: `Reisekostenabrechnung ${state.reise.anlass}: ${EUR(c.auszahlung)} Auszahlung.`,
        files,
      });

      ctx.state.computedResult = payload;
      ctx.state.computedResultFresh = true;
      ctx.sse.send('compute', { compute: payload });

      let gespeichertUnter: { slug: string; link: string; neu: boolean } | null = null;
      try {
        const { row, neu } = await speichern(
          userId,
          ctx.state.threadId,
          zumSpeichern(zeitraum.state, zeitraum.tatsaechlich, gespeichert),
          gespeichert
        );
        gespeichertUnter = {
          slug: buildAbrechnungSlug(row.titel, row.slug_suffix),
          link: abrechnungLink(row),
          neu,
        };
      } catch (err) {
        log.error(`[ReisekostenTool] save failed: ${err instanceof Error ? err.message : err}`);
      }

      log.info(
        `[ReisekostenTool] built ${fileName}, gesamt=${c.gesamt}, ` +
          `abrechnung=${gespeichertUnter?.slug ?? 'nicht gespeichert'}`
      );
      return {
        ok: true,
        fileName,
        aufstellung,
        ...(gespeichertUnter && { abrechnung: gespeichertUnter }),
        ...(hinweise.length > 0 && { hinweise }),
        note:
          `"${fileName}" steht bereits zum Download bereit` +
          (format === 'formular' && formular
            ? ` (${formular.label}, ausgefüllt${formular.hinweis})`
            : ' (eine Aufstellung, nicht das Formular der Gliederung)') +
          (input.format && input.format !== 'pdf' && !formular
            ? '. Für die Gliederung ist kein Formular hinterlegt – sag das und dass es sich in ' +
              'Einstellungen → Reisen & Briefe hochladen lässt'
            : '') +
          '. Erwähne das kurz; für die Datei KEINEN Link ausgeben. Will die Person das andere ' +
          'Format, erneut mit pdfErstellen=true und dem anderen format aufrufen. ' +
          (gespeichertUnter
            ? `Die Abrechnung ist unter Reisekosten ${gespeichertUnter.neu ? 'gespeichert' : 'aktualisiert'}: ` +
              `nenne den Link [In Reisekosten öffnen](${gespeichertUnter.link}) — dort lassen sich ` +
              'IBAN und Belege ergänzen. '
            : 'Speichern unter Reisekosten ist fehlgeschlagen; sag das kurz. ') +
          'Erinnere daran: ausdrucken, unterschreiben, Originalbelege beifügen.',
      };
    },
  });
}

const vollerZustand = (row: ReisekostenAbrechnungRow): ReisekostenState => ({
  ...row.state,
  stammdaten: { ...emptyReisekostenState().stammdaten, ...row.state.stammdaten },
});

const LISTE_MAX = 20;

/**
 * Die eigenen gespeicherten Abrechnungen: ohne `abrechnung` die Liste, mit ihr
 * eine ganz. Zum Ändern ruft das Modell danach `reisekosten_abrechnung` mit
 * dem slug und allen Angaben auf — eine Teil-Änderung gibt es nicht, weil die
 * Prüfung immer die ganze Abrechnung sehen muss.
 */
export function makeReisekostenLesenTool(ctx: ReisekostenToolCtx): Tool {
  return tool({
    description:
      'Gespeicherte Reisekostenabrechnungen der Person (im Chat oder unter Reisekosten ' +
      'angelegt) auflisten oder eine davon vollständig lesen, z. B. um sie zu ändern.',
    inputSchema: z.object({
      abrechnung: z
        .string()
        .optional()
        .describe('slug einer Abrechnung aus der Liste; weglassen = alle auflisten'),
    }),
    execute: async ({ abrechnung }) => {
      const userId = ctx.state.agentConfig?.userId ?? null;
      if (!userId) return { error: 'Keine Sitzung.' };

      if (!abrechnung?.trim()) {
        const rows = await listAbrechnungen(userId);
        return {
          ok: true,
          anzahl: rows.length,
          abrechnungen: rows.slice(0, LISTE_MAX).map((row) => ({
            slug: buildAbrechnungSlug(row.titel, row.slug_suffix),
            titel: row.titel || '(ohne Anlass)',
            status: row.status,
            reise: `${datumMitWochentag(row.state.reise.reisebeginn)} bis ${datumMitWochentag(row.state.reise.rueckkehr)}`,
            auszahlung: EUR(computeReisekosten(vollerZustand(row)).auszahlung),
            link: abrechnungLink(row),
          })),
          ...(rows.length > LISTE_MAX && { hinweis: `Nur die ${LISTE_MAX} zuletzt geänderten.` }),
        };
      }

      const row = await getAbrechnung(userId, abrechnung.trim());
      if (!row) return { error: `Keine Abrechnung „${abrechnung}".` };
      const c = computeReisekosten(vollerZustand(row));
      const { stammdaten, reise, ...rest } = row.state;
      return {
        ok: true,
        slug: buildAbrechnungSlug(row.titel, row.slug_suffix),
        status: row.status,
        link: abrechnungLink(row),
        stammdaten,
        reise: {
          ...reise,
          beginn: datumMitWochentag(reise.reisebeginn),
          rueckkehr: datumMitWochentag(reise.rueckkehr),
        },
        ...rest,
        belege: row.belege.length,
        aufstellung: {
          fahrtkosten: c.fahrtkosten.summe,
          verpflegung: c.verpflegung.summe,
          uebernachtung: c.uebernachtung.summe,
          gesamt: c.gesamt,
          auszahlung: c.auszahlung,
        },
        note:
          'Zum Ändern reisekosten_abrechnung mit abrechnung="<slug>" und ALLEN Angaben ' +
          'aufrufen (unveränderte aus dieser Abrechnung übernehmen). Status „eingereicht“: ' +
          'vorher fragen, ob sie wirklich geändert werden soll.',
      };
    },
  });
}
