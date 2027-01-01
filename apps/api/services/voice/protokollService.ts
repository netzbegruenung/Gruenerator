import {
  MAX_TASK_EXTRACTION_CHARS,
  TRANSCRIPT_SECTION_CHARS,
  type ProtokollTyp,
} from '@gruenerator/contracts';
import { generateText } from 'ai';

import { createLogger } from '../../utils/logger.js';
import { aiText } from '../ai/generate.js';
import { getModel, isProviderConfigured } from '../ai/providers.js';

import { readTranscript } from './transcriptReader.js';

const log = createLogger('protokoll');

interface ProtokollRequest {
  inputText: string;
  protokollTyp: ProtokollTyp;
  notes?: string | null;
}

/** The numbers let the UI say what a cut left out. */
export interface TodoListResult {
  content: string;
  truncated: boolean;
  coveredChars: number;
  totalChars: number;
}

/**
 * Speaker names are spoken when people greet each other and sign off, so the
 * opening and closing stretches carry nearly all the evidence. Sampling both
 * ends keeps a long transcript inside the context window without losing the
 * part that actually answers the question.
 */
const SPEAKER_SAMPLE_CHARS = 6000;

function sampleForSpeakerIdentification(text: string): string {
  if (text.length <= SPEAKER_SAMPLE_CHARS * 2) return text;
  return `${text.slice(0, SPEAKER_SAMPLE_CHARS)}\n\n[… gekürzt …]\n\n${text.slice(-SPEAKER_SAMPLE_CHARS)}`;
}

const SYSTEM_PROMPT = `Du bist ein erfahrener Protokollführer für politische Gremien, Vereine und Organisationen. Du erstellst präzise, gut strukturierte Sitzungsprotokolle aus Transkriptionen.

**Protokollarten:**

1. **Sitzungsprotokoll**: Ausführliche Dokumentation mit Diskussionsverlauf, Wortbeiträgen und Beschlüssen
2. **Ergebnisprotokoll**: Fokus auf Beschlüsse, Ergebnisse und Aufgaben — keine Diskussionsdetails
3. **Verlaufsprotokoll**: Chronologische Dokumentation aller Beiträge in der Reihenfolge ihres Auftretens

**Struktur:**
- Anwesende/Teilnehmende (falls erkennbar)
- Tagesordnungspunkte (TOPs)
- Für jeden TOP: Diskussion/Verlauf und Beschlüsse
- Aufgaben und Verantwortlichkeiten
- Nächste Schritte/Termine

**Formatierung:**
- Klare Überschriften und Nummerierung (Markdown)
- Beschlüsse mit **Beschluss:** hervorheben
- Aufgaben mit Verantwortlichen und Fristen
- Sachlich und neutral formulieren`;

function getProtokollModel() {
  if (isProviderConfigured('litellm')) return getModel('litellm');
  if (isProviderConfigured('mistral')) return getModel('mistral');
  throw new Error('Kein AI-Provider konfiguriert');
}

// Speaker identification runs on long, diarized transcripts — Mistral Medium (long
// context) handles the full text without truncation. Falls back to the generic
// protokoll model only if Mistral is unconfigured (diarization itself requires it).
function getSpeakerModel() {
  if (isProviderConfigured('mistral')) return getModel('mistral');
  return getProtokollModel();
}

export async function identifySpeakers(
  diarizedText: string,
  { namesOnly = false }: { namesOnly?: boolean } = {}
): Promise<Record<string, string>> {
  const speakerIds = [...new Set(diarizedText.match(/\[speaker_\d+\]/g) || [])].map((s) =>
    s.slice(1, -1)
  );
  if (speakerIds.length === 0) return {};

  log.debug('[Protokoll] Identifying speakers:', speakerIds);

  const result = await generateText({
    model: getSpeakerModel(),
    system: `Du analysierst Transkriptionen mit Sprecher*innen-Markierungen und identifizierst die Namen der Sprecher*innen anhand von Kontexthinweisen im Text (z.B. "Herr X", "Frau Y", direkte Ansprachen, Namensnennung).

Antworte NUR mit einem JSON-Objekt, das Speaker-IDs auf Namen abbildet. ${
      namesOnly
        ? 'Nenne nur Namen, die im Gespräch fallen und klar zu dieser Stimme gehören. Rate nie: Bist du nicht sicher, lass die Speaker-ID weg. Rollen wie "Moderator*in" sind keine Namen.'
        : 'Wenn du einen Namen nicht sicher zuordnen kannst, verwende eine beschreibende Rolle (z.B. "Moderator*in", "Interviewer*in").'
    }

Beispiel-Antwort:
{"speaker_0": "Markus Lanz", "speaker_1": "Eva Dunz", "speaker_2": "Roderich Kiesewetter"}`,
    prompt: `Identifiziere die Sprecher*innen in dieser Transkription:\n\n${sampleForSpeakerIdentification(diarizedText)}\n\nSpeaker-IDs: ${speakerIds.join(', ')}\n\nAntwort als JSON:`,
    temperature: 0.1,
    maxOutputTokens: 8000,
  });

  // A failure here degrades to `Sprecher*in N` labels rather than breaking the
  // transcript, so it stays non-fatal — but it is logged loudly enough to tell
  // "no names found" apart from "the model returned something unusable".
  const jsonMatch = result.text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    log.warn(`[Protokoll] Speaker identification: no JSON in ${result.text.length} characters`);
    return {};
  }
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const mapping = Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
      )
    );
    log.debug(`[Protokoll] Speakers named: ${Object.keys(mapping).length}`);
    return mapping;
  } catch {
    log.warn(`[Protokoll] Speaker mapping is not valid JSON (${result.text.length} characters)`);
    return {};
  }
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The checklist document wants HTML; the notes are markdown bullets under `### topic`. */
function tasksToHtml(tasks: string, title: string): string {
  const html = [`<h1>${escapeHtml(title)}</h1>`];
  let open = false;
  const closeList = () => {
    if (open) html.push('</ul>');
    open = false;
  };
  for (const line of tasks.split('\n')) {
    const topic = /^#+\s+(.+)$/.exec(line)?.[1];
    const task = /^\s*(?:[-*•]|\d+[.)])\s+(.+)$/.exec(line)?.[1];
    if (topic) {
      closeList();
      html.push(`<h2>${escapeHtml(topic)}</h2>`);
    } else if (task) {
      if (!open) html.push('<ul>');
      open = true;
      html.push(`<li><input type="checkbox">${escapeHtml(task.replace(/\*\*/g, ''))}</li>`);
    }
  }
  closeList();
  return html.join('\n');
}

function cutToLimit(text: string): string {
  if (text.length > MAX_TASK_EXTRACTION_CHARS) {
    log.warn(`[Protokoll] Input cut from ${text.length} to ${MAX_TASK_EXTRACTION_CHARS} chars`);
  }
  return text.slice(0, MAX_TASK_EXTRACTION_CHARS);
}

export async function extractTodoList(inputText: string, title?: string): Promise<TodoListResult> {
  const covered = cutToLimit(inputText);
  const { tasks } = await readTranscript(covered);
  return {
    content: tasksToHtml(tasks, title ?? 'Aufgaben'),
    truncated: covered.length < inputText.length,
    coveredChars: covered.length,
    totalChars: inputText.length,
  };
}

/** The page waits 310 s for a protocol. */
const PROTOKOLL_BUDGET_MS = 300_000;

/** Only the writing call gets them: reading in sections has to find everything. */
function notesBlock(notes?: string | null): string {
  if (!notes?.trim()) return '';
  return `\n\nEigene Stichworte einer teilnehmenden Person:\n\n<stichworte>\n${notes.trim()}\n</stichworte>\n\nStichworte zeigen, was wichtig war. Fakten kommen aus der Transkription.`;
}

function writeProtokoll(
  protokollTyp: ProtokollTyp,
  source: string,
  timeoutMs: number
): Promise<string> {
  return aiText({
    lane: 'protokoll',
    system: SYSTEM_PROMPT,
    prompt: `Erstelle ein ${protokollTyp} aus ${source}\n\nBitte erstelle ein professionelles, gut strukturiertes Protokoll.`,
    temperature: 0.3,
    timeoutMs,
  });
}

export async function generateProtokoll({
  inputText,
  protokollTyp,
  notes,
}: ProtokollRequest): Promise<string> {
  if (inputText.length <= TRANSCRIPT_SECTION_CHARS) {
    return writeProtokoll(
      protokollTyp,
      `folgender Transkription:\n\n<transkription>\n${inputText}\n</transkription>${notesBlock(notes)}`,
      PROTOKOLL_BUDGET_MS
    );
  }

  const startedAt = Date.now();
  const covered = cutToLimit(inputText);
  const { course, tasks } = await readTranscript(covered);
  // The tasks are appended here, not rewritten by the model: asked to carry
  // them over, it dropped up to two thirds of the casually promised ones.
  const protokoll = await writeProtokoll(
    protokollTyp,
    `folgender Mitschrift:\n\n<mitschrift>\n${course}\n</mitschrift>${notesBlock(notes)}\n\nFühre keine Aufgaben auf: Die vollständige Aufgabenliste wird danach als eigener Abschnitt angehängt.`,
    // Reading ends within the default 120 s, so at least 180 s are left.
    PROTOKOLL_BUDGET_MS - (Date.now() - startedAt)
  );
  const parts = [protokoll];
  if (tasks) parts.push(`## Aufgaben\n\n${tasks}`);
  if (covered.length < inputText.length) {
    const percent = Math.round((covered.length / inputText.length) * 100);
    parts.push(
      `**Hinweis:** Für dieses Protokoll wurden nur die ersten ${percent} % des Textes ausgewertet.`
    );
  }
  return parts.join('\n\n');
}

/** The minutes without lists: the caller appends decisions and tasks it already has. */
export async function writeMinutes({
  inputText,
  protokollTyp,
}: Omit<ProtokollRequest, 'notes'>): Promise<string> {
  const startedAt = Date.now();
  const source =
    inputText.length <= TRANSCRIPT_SECTION_CHARS
      ? `folgender Transkription:\n\n<transkription>\n${inputText}\n</transkription>`
      : `folgender Mitschrift:\n\n<mitschrift>\n${(await readTranscript(inputText)).course}\n</mitschrift>`;
  return writeProtokoll(
    protokollTyp,
    `${source}\n\nSchreib keine Abschnitte mit Beschlüssen oder Aufgaben: Beide Listen werden danach vollständig angehängt.`,
    PROTOKOLL_BUDGET_MS - (Date.now() - startedAt)
  );
}
