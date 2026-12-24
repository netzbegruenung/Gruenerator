/**
 * Reads a long transcript in sections, once, for everything built from it.
 *
 * Measured on 2026-12-24 with an invented two-hour meeting (105k characters)
 * and twelve casually promised tasks, Gemma 4 `:eco`, three runs each: reading
 * the whole text found 19 of 36 tasks, sections of 50k 24, of 25k 27 and of 12k
 * all 36, for about 1.0 instead of 0.7 cents. The size matters, not the
 * number of calls: a model loses single sentences in a long text.
 *
 * Small sections also stay on `:eco`. `meliousThinkingFetch` sends requests
 * above roughly 108k characters to `:speed`.
 */
import { TRANSCRIPT_SECTION_CHARS } from '@gruenerator/contracts';

import { aiText } from '../ai/generate.js';

export interface TranscriptNotes {
  /** Bullets on what was said and decided, in the order of the meeting. */
  course: string;
  /** Markdown bullets, one per task, grouped under `### topic`. */
  tasks: string;
}

const READ_PROMPT = `Du liest einen Abschnitt aus dem Transkript einer Sitzung. Aus deinen Notizen entstehen danach Protokoll, Aufgabenliste und Aufgaben-Board.

Antworte in genau diesem Format:

## Verlauf
- je Thema die wichtigsten Beiträge mit Namen und genauen Zahlen, in der Reihenfolge des Gesprächs, und jeder Beschluss (beginnt mit "Beschluss:")

## Aufgaben
### Thema
- jede Aufgabe und jede Zusage, auch wenn sie nur in einem einzelnen Satz fällt: Aufgabe (Verantwortliche, Frist)

Regeln:
- Nur, was im Abschnitt gesagt wird. Unbekannte Verantwortliche oder Fristen lässt du weg.
- Eine Aufgabe steht nur einmal da. Bloße Ideen und Meinungen sind keine Aufgaben.
- Gibt es keine Aufgaben, bleibt der Teil "## Aufgaben" leer.`;

/** The last good place to cut: between contributions, else sentences, else words. */
function cutPosition(window: string): number {
  for (const mark of ['\n\n', '\n', '. ', '? ', '! ', ' ']) {
    const at = window.lastIndexOf(mark);
    if (at > window.length / 2) return at + mark.length;
  }
  return window.length;
}

export function splitTranscript(text: string): string[] {
  const sections: string[] = [];
  let rest = text;
  while (rest.length > TRANSCRIPT_SECTION_CHARS) {
    const at = cutPosition(rest.slice(0, TRANSCRIPT_SECTION_CHARS));
    sections.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  return [...sections, rest];
}

function parseNotes(answer: string): TranscriptNotes {
  // Models vary the heading. Missed, its tasks would silently be gone.
  const headingOf = (name: string) => new RegExp(`^#+\\s+\\**${name}:?\\**:?\\s*$`, 'm');
  const heading = headingOf('Aufgaben').exec(answer);
  const course = heading ? answer.slice(0, heading.index) : answer;
  const tasks = heading ? answer.slice(heading.index + heading[0].length) : '';
  return { course: course.replace(headingOf('Verlauf'), '').trim(), tasks: tasks.trim() };
}

/** A section that cannot be read fails the whole call: a gap would go unnoticed. */
export async function readTranscript(text: string): Promise<TranscriptNotes> {
  const notes = await Promise.all(
    splitTranscript(text).map(async (section) =>
      parseNotes(
        await aiText({
          lane: 'protokoll',
          system: READ_PROMPT,
          prompt: `<abschnitt>\n${section}\n</abschnitt>`,
          temperature: 0.2,
        })
      )
    )
  );
  const join = (key: keyof TranscriptNotes) =>
    notes
      .map((n) => n[key])
      .filter(Boolean)
      .join('\n\n');
  return { course: join('course'), tasks: join('tasks') };
}
