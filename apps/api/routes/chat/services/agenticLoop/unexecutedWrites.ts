/**
 * Schreibaufrufe, die in diesem Turn nichts bewirkt haben, und die
 * Erfolgsmeldungen, die ihnen widersprechen.
 *
 * Live 27.12.2026: die Karte „Termin löschen" war abgelehnt, das Werkzeug
 * meldete „es ist nichts passiert. Behaupte nichts anderes", und die Antwort
 * hieß „Ich habe den Jour fixe gelöscht". Der Hinweis im Ergebnis genügt also
 * nicht; hier entscheidet der fertige Text, Satz für Satz, gegen die Schritte.
 *
 * Rein, einzeln geprüft in `unexecutedWrites.vitest.ts`.
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';

import { INTERNAL_APPROVAL_REQUIRED_TOOLS } from './approvalPolicy.js';
import { DENIED_PREFIX, readMcpResult, type PersistedStep } from './types.js';

interface WriteKind {
  /** Womit die Antwort Vollzug meldet. */
  claims: RegExp;
  /** Was stattdessen stimmt. */
  truth: string;
}

const verbs = (list: string) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, 'iu');

const DELETED = 'gelöscht|entfernt|abgesagt|gestrichen|verschoben';
const CHANGED =
  'geändert|verschoben|verlegt|aktualisiert|angepasst|umbenannt|eingetragen|ergänzt|gesetzt|eingestellt';
const CREATED = 'notiert|vorgemerkt|angelegt|eingetragen|erstellt|hinzugefügt|gespeichert|gesetzt';
const SHARED = 'geteilt|freigegeben|geschickt|gesendet|verschickt';

const WRITES: Readonly<Record<string, WriteKind>> = {
  termin_anlegen: { claims: verbs(CREATED), truth: 'Der Termin wurde nicht angelegt.' },
  termin_bearbeiten: { claims: verbs(CHANGED), truth: 'Der Termin wurde nicht geändert.' },
  termin_loeschen: { claims: verbs(DELETED), truth: 'Der Termin wurde nicht gelöscht.' },
  meeting_aufgaben_uebernehmen: {
    claims: verbs(`übernommen|${CREATED}`),
    truth: 'Die Aufgaben wurden nicht übernommen.',
  },
  meeting_teilen: { claims: verbs(SHARED), truth: 'Das Meeting wurde nicht geteilt.' },
  terminumfrage_anlegen: {
    claims: verbs(CREATED),
    truth: `Die Umfrage (${SCHEDULE_POLL_COPY.name}) wurde nicht angelegt.`,
  },
  terminumfrage_bearbeiten: {
    claims: verbs(CHANGED),
    truth: `Die Umfrage (${SCHEDULE_POLL_COPY.name}) wurde nicht geändert.`,
  },
  terminumfrage_antworten: {
    claims: verbs('eingetragen|beantwortet|geantwortet|zugesagt|abgesagt|abgestimmt|gespeichert'),
    truth: `Deine Antwort in der Umfrage (${SCHEDULE_POLL_COPY.name}) wurde nicht eingetragen.`,
  },
  terminumfrage_teilen: {
    claims: verbs(SHARED),
    truth: `Die Umfrage (${SCHEDULE_POLL_COPY.name}) wurde nicht geteilt.`,
  },
  terminumfrage_festlegen: {
    claims: verbs('festgelegt|bestätigt|eingetragen|fixiert'),
    truth: 'Der Termin wurde nicht festgelegt.',
  },
  terminumfrage_loeschen: {
    claims: verbs(DELETED),
    truth: `Die Umfrage (${SCHEDULE_POLL_COPY.name}) wurde nicht gelöscht.`,
  },
};

export interface UnexecutedWrite extends WriteKind {
  outcome: 'denied' | 'failed' | 'never_called';
}

/**
 * „Ich habe den Neujahrsputz … in deinen Kalender eingetragen", ohne einen
 * einzigen Aufruf (live 27.12.2026). Nur die Ich-Form mit Kalender oder Termin;
 * in einen Text oder eine Tabelle darf das Modell Termine ohne Werkzeug eintragen.
 */
const NEVER_CALLED: UnexecutedWrite = {
  claims: new RegExp(
    '^(?=.*(?<!\\p{L})ich(?!\\p{L}))(?=.*(?:kalender|termin))' +
      '(?!.*(?:einladung|text|mail|brief|entwurf|tabelle|dokument|liste|plan))' +
      `.*(?<!\\p{L})(?:${CREATED}|gelöscht|verschoben|verlegt)[\\s*.!]*$`,
    'isu'
  ),
  truth: 'Im Kalender ist noch nichts eingetragen oder geändert. Soll ich das jetzt machen?',
  outcome: 'never_called',
};

const succeeded = (step: PersistedStep) => step.ok !== false && readMcpResult(step.result).ok;

/** Ein Konnektor-Aufruf zählt als möglicher Schreibaufruf, solange sein Server ihn nicht als lesend ausweist. */
const mayHaveWritten = (step: PersistedStep, isReadOnly: (toolName: string) => boolean) =>
  (step.serverName != null && !isReadOnly(step.toolName)) ||
  step.toolName in WRITES ||
  INTERNAL_APPROVAL_REQUIRED_TOOLS.has(step.toolName);

/**
 * Leer, sobald irgendein Schreibaufruf gelang: „angelegt" meint dann vielleicht
 * den, und eine wahre Meldung zu streichen wäre der schlimmere Fehler.
 */
export function unexecutedWrites(
  steps: readonly PersistedStep[],
  /** Die Schritte früherer Turns; `null`, wenn sie unbekannt sind oder es den Kalender nicht gibt. */
  earlier: readonly PersistedStep[] | null = null,
  isReadOnly: (toolName: string) => boolean = () => false
): UnexecutedWrite[] {
  const wrote = (s: PersistedStep) => mayHaveWritten(s, isReadOnly) && succeeded(s);
  if (steps.length === 0) {
    // „Ja, den habe ich eingetragen" stimmt, wenn es vorhin geschah.
    return earlier && !earlier.some(wrote) ? [NEVER_CALLED] : [];
  }
  if (steps.some(wrote)) return [];
  const writes = steps.filter((s) => !s.serverName && s.toolName in WRITES);
  const last = new Map(writes.map((s) => [s.toolName, s]));
  return [...last.values()].map((step) => ({
    ...WRITES[step.toolName]!,
    outcome: String(readMcpResult(step.result).error).startsWith(DENIED_PREFIX)
      ? ('denied' as const)
      : ('failed' as const),
  }));
}

/** Vollzug meldet nur das Perfekt; „wird gelöscht" oder „soll ich löschen?" nicht. */
const DONE = /(?<!\p{L})(?:habe?|hab|wurden?|ist|sind)(?!\p{L})/iu;
const HEDGED =
  /\?\s*$|(?<!\p{L})(?:nichts?|kein\p{L}*|nie|noch|sobald|wenn|falls|soll\p{L}*|konnte\p{L}*)(?!\p{L})/iu;
const BARE_DONE = /^(?:(?:ist |schon )?erledigt|fertig|alles klar, erledigt)\s*[.!]*$/iu;

export function replaceUnexecutedClaims(
  text: string,
  unexecuted: readonly UnexecutedWrite[]
): { text: string; removed: string[] } {
  const removed: string[] = [];
  if (unexecuted.length === 0) return { text, removed };
  const truths = new Set<string>();
  let denied = false;
  // Ungerade Einträge sind Trenner und bleiben, damit Absätze und Listen heil
  // bleiben. „5. Januar" ist kein Satzende.
  const parts = text.split(/((?<=(?<!\d)[.!?]|\d[!?])[ \t]+|\s*\n\s*)/);
  for (let i = 0; i < parts.length; i += 2) {
    const sentence = parts[i]!;
    const hit = BARE_DONE.test(sentence.trim())
      ? unexecuted.find((write) => write.outcome !== 'never_called')
      : DONE.test(sentence) && !HEDGED.test(sentence)
        ? unexecuted.find((write) => write.claims.test(sentence))
        : undefined;
    if (!hit) continue;
    removed.push(sentence.trim());
    parts[i] = truths.has(hit.truth) ? '' : hit.truth;
    truths.add(hit.truth);
    denied ||= hit.outcome === 'denied';
  }
  if (removed.length === 0) return { text, removed };
  const corrected = parts.join('').trim();
  return {
    text: denied && !corrected.endsWith('?') ? `${corrected} Was soll anders sein?` : corrected,
    removed,
  };
}
