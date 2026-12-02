/**
 * Was ein Notebook-Turn über den Bestand im Ganzen braucht, entschieden vom
 * Entscheidungsmodell (`aiDecide`) — damit der Chatmodus es vorab berechnen
 * kann, ohne Werkzeug-Loop.
 *
 * Die Chat-Pipeline sieht nur die Auszüge der Suche. Im Eval vom 27.11.2026
 * (`gruenerator-intern/evals/notebook-docq-2026-11-27.md`) hat sie deshalb
 * Wortzählungen aus dem Kontext geraten („23" statt 27) und eine genannte Seite
 * nicht gefunden. Zählung und Seitentext rechnet `notebookTurnFacts.ts` ohne
 * Modell aus; hier fällt nur die Entscheidung, ob und welche.
 *
 * Ein Aufruf mit allen Fragen, die Unterscheidung steht in den Kriterien, nicht
 * in der Anweisung — lange Anweisungen machten die Modelle schlechter (gemessen
 * am früheren Moduswächter in `evals/metis`). Die Seitenzahl kommt in einem zweiten Aufruf, nur wenn eine
 * Seite gefragt UND ein Dokument gewählt ist — ihre Optionen hängen am Dokument.
 * Hat das Notebook mehr Quellen als `DOC_OPTION_LIMIT`, fehlt die Dokumentfrage
 * im ersten Aufruf; ist eine Seite gefragt, kommt sie danach mit einer Auswahl
 * (`pageDocumentCandidates`: Titel, die zur Frage passen, dann die Dokumente der
 * besten Suchtreffer). Die Zählung wartet dafür nicht auf die Suche.
 * Freitext kann das Modell nicht: den Suchbegriff fürs Zählen liefert
 * `extractSearchTerms`.
 */
import {
  aiDecide,
  type ChoiceAnswer,
  type ChoiceQuestion,
  type DecideCall,
} from '../../../services/ai/decide.js';
import { createLogger } from '../../../utils/logger.js';

import type { InventoryItem, InventoryList } from './notebookInventory.js';

const log = createLogger('NotebookTurnNeeds');

/** Die letzten zwei Wechsel (Frage + Antwort) reichen für eine Folgefrage. */
const HISTORY_MESSAGES = 4;
const HISTORY_ANSWER_CHARS = 300;

/** Ein Eintrag des Verlaufs vor der Frage, so weit die Entscheidung ihn braucht. */
export interface NotebookHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Frage samt der letzten zwei Wechsel, als Zustand für das Entscheidungsmodell. */
export function formatNeedsPrompt(
  question: string,
  history: readonly NotebookHistoryTurn[]
): string {
  const lines = history.slice(-HISTORY_MESSAGES).map((t) => {
    if (t.role === 'user') return `Nutzer*in: ${t.content}`;
    const text =
      t.content.length > HISTORY_ANSWER_CHARS
        ? `${t.content.slice(0, HISTORY_ANSWER_CHARS)}…`
        : t.content;
    return `Antwort: ${text}`;
  });
  const current = `Letzte Nachricht: "${question}"`;
  return lines.length > 0 ? `Bisheriger Verlauf:\n${lines.join('\n')}\n\n${current}` : current;
}

/** Mehr Dokumente als Optionen sprengen die Anfrage (12.000 Bytes) und die Trennschärfe. */
export const DOC_OPTION_LIMIT = 25;
/** So viele Kandidaten bekommt die Dokumentfrage, wenn das Notebook mehr Quellen hat. */
export const PAGE_DOC_SHORTLIST = 10;
/** Mehr Seiten als Optionen: dann wird keine Seite gelesen. */
export const PAGE_OPTION_LIMIT = 60;
const TITLE_CHARS = 100;
const TIMEOUT_MS = 1500;
const NO_DOCUMENT = 'keins';

export interface NotebookTurnNeeds {
  /** Wörtliche Vorkommen über alle Quellen zählen oder finden. */
  count: boolean;
  /** Den Text einer bestimmten Seite eines Dokuments lesen. */
  page: { sourceId: string; page: number } | null;
  /** Kleinste `confidence` der beantworteten Fragen. */
  confidence: number;
}

type Decide = (call: DecideCall<string>) => Promise<Partial<Record<string, ChoiceAnswer>>>;

const YES_NO = (yes: string, no: string): Record<string, string> => ({ ja: yes, nein: no });

export const ZAEHLEN: ChoiceQuestion = {
  type: 'choice',
  instructions:
    'Muss für die letzte Nachricht ein Wort in den Quellen gezählt oder gesucht werden?',
  criteria: YES_NO(
    'sie fragt, WIE OFT ein bestimmtes Wort oder eine Formulierung in den Quellen vorkommt, IN WELCHEN Quellen es wörtlich steht, oder ob ein Satz wörtlich drinsteht',
    'alles andere – die Anzahl oder Seitenzahl der Dokumente, wie oft ein THEMA behandelt wird, eine Zahl, ein Betrag oder ein Datum aus einer Quelle, jede Inhaltsfrage'
  ),
};

export const STELLE: ChoiceQuestion = {
  type: 'choice',
  instructions: 'Soll der Text einer Seite gelesen werden, deren Seitenzahl genannt ist?',
  criteria: YES_NO(
    'die Nachricht nennt eine SEITENZAHL wie „Seite 3" oder „S. 7" (oder „weiter"/„nächste Seite" nach einer gelesenen Seite im Verlauf) und will wissen, was auf dieser Seite steht',
    'keine Seitenzahl genannt – Inhaltsfragen, Abschnitte, Kapitel und Absätze, ein Wort oder Zitat wörtlich prüfen oder zählen, auch die Frage „auf welcher Seite steht X"; Ziffern in einem Dokumentnamen wie „WP-05" sind keine Seite'
  ),
};

function documentQuestion(items: readonly InventoryItem[]): ChoiceQuestion | null {
  if (items.length === 0 || items.length > DOC_OPTION_LIMIT) return null;
  const criteria: Record<string, string> = {};
  for (const item of items) criteria[item.ref] = item.title.slice(0, TITLE_CHARS);
  criteria[NO_DOCUMENT] = 'kein bestimmtes Dokument ist gemeint';
  return {
    type: 'choice',
    instructions: 'Welches Dokument meint die letzte Nachricht?',
    criteria,
  };
}

const titleTokens = (s: string): string[] =>
  s
    .toLocaleLowerCase('de')
    .replace(/\.[a-z0-9]{2,4}$/, '')
    .split(/[^\p{L}\p{N}]+/u)
    // Kurze Wörter tragen keinen Titel; eine einzelne Ziffer ist meist die Seite.
    .filter((t) => t.length >= 4 || (t.length >= 2 && /\d/.test(t)));

/**
 * Die Dokumente, unter denen die Dokumentfrage wählt, wenn das Notebook zu viele
 * Quellen für alle als Optionen hat. Nur Quellen mit Seiten. Zuerst die, deren
 * Titelwörter in der Frage stehen (mehr Treffer zuerst; ein Frage-Wort darf das
 * Titelwort verlängern, „Satzungen" findet „Satzung"), dann die Suchtreffer in
 * ihrer Reihenfolge.
 */
export function pageDocumentCandidates(
  items: readonly InventoryItem[],
  question: string,
  hitDocumentIds: readonly string[]
): InventoryItem[] {
  const withPages = items.filter((i) => i.pages !== null && i.pages > 0);
  const asked = titleTokens(question);
  const byTitle = withPages
    .map((item) => ({
      item,
      score: titleTokens(item.title).filter((t) => asked.some((q) => q.startsWith(t))).length,
    }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.item);
  const byRef = new Map(withPages.map((i) => [i.ref, i]));
  const byHit = hitDocumentIds.flatMap((id) => byRef.get(id) ?? []);
  return [...new Set([...byTitle, ...byHit])].slice(0, PAGE_DOC_SHORTLIST);
}

function pageQuestion(title: string, pages: number): ChoiceQuestion {
  const criteria: Record<string, string> = {};
  for (let p = 1; p <= pages; p++) criteria[String(p)] = `Seite ${p}`;
  return {
    type: 'choice',
    instructions: `Welche Seite von „${title.slice(0, TITLE_CHARS)}" ist gemeint?`,
    criteria,
  };
}

export async function decideNotebookTurnNeeds(
  input: {
    question: string;
    history: readonly NotebookHistoryTurn[];
    inventory: readonly InventoryList[];
    /** Dokument-Ids der Suchtreffer, nach Rang; nur gefragt, wenn eine Seite über zu viele Quellen gesucht ist. */
    searchHits?: () => Promise<readonly string[]>;
  },
  deps: { decide: Decide } = { decide: aiDecide }
): Promise<NotebookTurnNeeds | null> {
  const state = formatNeedsPrompt(input.question, input.history);
  const items = input.inventory.flatMap((l) => l.items);
  const dokument = documentQuestion(items);
  try {
    const first = await deps.decide({
      label: 'NotebookTurnNeeds',
      state,
      questions: {
        zaehlen: ZAEHLEN,
        stelle: STELLE,
        ...(dokument ? { dokument } : {}),
      },
      timeoutMs: TIMEOUT_MS,
    });
    const { zaehlen, stelle } = first;
    if (!zaehlen || !stelle) throw new Error('decision answer incomplete');
    const confidences = [zaehlen.confidence, stelle.confidence];
    let page: NotebookTurnNeeds['page'] = null;

    let picked = dokument ? first.dokument?.choice : undefined;
    if (stelle.choice === 'ja' && !dokument && items.length > DOC_OPTION_LIMIT) {
      const hits = input.searchHits ? await input.searchHits() : [];
      const shortlist = documentQuestion(pageDocumentCandidates(items, input.question, hits));
      if (shortlist) {
        const chosen = await deps.decide({
          label: 'NotebookTurnNeeds:document',
          state,
          questions: { dokument: shortlist },
          timeoutMs: TIMEOUT_MS,
        });
        picked = chosen.dokument?.choice;
        if (chosen.dokument) confidences.push(chosen.dokument.confidence);
      }
    }
    const item = picked && picked !== NO_DOCUMENT ? items.find((i) => i.ref === picked) : undefined;
    if (stelle.choice === 'ja' && item?.pages && item.pages <= PAGE_OPTION_LIMIT) {
      const second = await deps.decide({
        label: 'NotebookTurnNeeds:page',
        state,
        questions: { seite: pageQuestion(item.title, item.pages) },
        timeoutMs: TIMEOUT_MS,
      });
      const n = second.seite ? Number.parseInt(second.seite.choice, 10) : Number.NaN;
      if (second.seite && Number.isInteger(n) && n >= 1 && n <= item.pages) {
        page = { sourceId: item.ref, page: n };
        confidences.push(second.seite.confidence);
      }
    }

    return {
      count: zaehlen.choice === 'ja',
      page,
      confidence: Math.min(...confidences),
    };
  } catch (err) {
    log.warn(
      `[NotebookTurnNeeds] decision failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return null;
  }
}
