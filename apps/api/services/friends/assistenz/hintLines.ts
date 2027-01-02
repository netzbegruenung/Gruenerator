/**
 * Die Hinweise: zu jedem Fund schreibt das Modell zwei bis vier Sätze oder
 * schweigt. Der Auftrag liegt im internen Repo (`friends/assistenz-hinweise.md`).
 *
 * Der Code prüft den Text gegen das Faktenblatt und hängt die Belege an.
 * Anders als beim Briefing gibt es keinen festen Ersatztext: fehlt der Auftrag,
 * scheitert der Aufruf oder besteht keine Antwort die Prüfung, ist das Ergebnis
 * `null`, und der Fund liegt morgen wieder vor.
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type FriendHintKind, type FriendTone } from '@gruenerator/contracts';
import { z } from 'zod';

import { createLogger } from '../../../utils/logger.js';
import { aiObject } from '../../ai/generate.js';
import { embedUntrusted, withInstructionHierarchy } from '../../ai/untrustedContent.js';
import { BRIEFING_LANE, BRIEFING_MODEL } from '../../briefing/model.js';
import { weekdayOf } from '../../briefing/time.js';
import { getInternalFriendPrompt } from '../../skills/internalPrompts.js';

import { escapeMarkdown, safeUrl } from './composeBriefing.js';
import {
  BANNED,
  EMOJI,
  INJECTION_REMARK,
  inventedClock,
  LINK,
  numbersIn,
} from './personalLines.js';

import type { StructuredValidation } from '../../ai/structuredParsing.js';
import type { BriefingLocale } from '../../briefing/types.js';
import type { ThreadTail } from '../friendInputs.js';
import type { Find } from './finds.js';
import type { RecentHint } from './hintInputs.js';

const log = createLogger('briefing:hints');

export const HINT_MAX = 500;
export const MAX_HINTS = 2;
const TIMEOUT_MS = 15_000;

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

export const HINT_KIND_LABEL: Record<FriendHintKind, string> = {
  ueberschneidung: 'Terminüberschneidung',
  zwei_zeiten: 'Zwei Zeiten für einen Termin',
  karte_liegt: 'Karte liegt lange',
  erwaehnung: 'Unbeantwortete Erwähnung',
  umfrage: `${SCHEDULE_POLL_COPY.name} läuft ab`,
};

export interface HintPromptInput {
  finds: readonly Find[];
  tone: FriendTone;
  locale: BriefingLocale;
  firstName: string | null;
  memoryLines: string;
  threadTail: ThreadTail;
  recent: readonly RecentHint[];
}

/** `text: null` heißt schweigen. */
export interface HintVerdict {
  find: Find;
  text: string | null;
  reason: string;
}

const handle = (index: number) => `F${index + 1}`;

const shortDay = (day: string): string => `${day.slice(8, 10)}.${day.slice(5, 7)}.`;

const THUMBS = { positive: '👍', negative: '👎' } as const;

const foreign = (lines: readonly string[]) => embedUntrusted('eigene_inhalte', lines.join('\n'));

export function hintPrompt(input: HintPromptInput, today: string): string {
  const lines: string[] = [
    // Nur der Wochentag: eine Zahl von hier stünde in keinem Faktenblatt.
    `Heute: ${WEEKDAYS[weekdayOf(today)]}`,
    // Sonst schweigt das Modell an einem abgewählten Tag, den der Rahmen längst geprüft hat.
    'Dieser Lauf ist erwünscht: Wochentage und Uhrzeit der Person sind schon geprüft und kein Grund zu schweigen.',
    `Land: ${input.locale === 'de-AT' ? 'Österreich' : 'Deutschland'}`,
    `Vorname: ${input.firstName ?? '(unbekannt)'}`,
    `Ton: ${input.tone}`,
  ];
  input.finds.forEach((find, i) => {
    lines.push(
      '',
      `[${handle(i)}] ${HINT_KIND_LABEL[find.kind]}`,
      foreign(find.facts.map((f) => `- ${f.label}: ${f.value}`))
    );
    if (find.notRead) lines.push(`Nicht gelesen: ${find.notRead}`);
  });
  if (input.memoryLines) {
    lines.push('', '## Gedächtnis', embedUntrusted('gedaechtnis', input.memoryLines));
  }
  if (input.threadTail.length > 0) {
    lines.push(
      '',
      '## Ende des Chats (älteste zuerst)',
      foreign(input.threadTail.map((m) => `${m.role === 'user' ? 'Person' : 'Du'}: ${m.content}`))
    );
  }
  if (input.recent.length > 0) {
    lines.push(
      '',
      '## Deine letzten Hinweise',
      ...input.recent.map((r) =>
        [
          `- ${HINT_KIND_LABEL[r.kind]}`,
          shortDay(r.day),
          ...(r.feedback ? [THUMBS[r.feedback]] : []),
        ].join(', ')
      )
    );
  }
  lines.push('', 'Gib für jeden Fund dein Urteil über das Tool hinweise_abgeben ab.');
  return lines.join('\n');
}

const outputSchema = z.object({
  hints: z.array(
    z.object({
      find: z.string(),
      write: z.boolean(),
      text: z.string().nullable().optional(),
      reason: z.string(),
    })
  ),
});

/** Listen, Überschriften, Fett und Kursiv: ein Hinweis ist reiner Fließtext. */
const FORMATTING = /^(?:[-*•+]|#+)\s|\*|__|`/;

/** Der erste Verstoß eines Texts, oder null. Die Meldungen zitieren keine Titel. */
function textError(text: string, find: Find, tone: FriendTone): string | null {
  if (text.length < 1 || text.length > HINT_MAX) {
    return `text braucht 1 bis ${HINT_MAX} Zeichen (hat ${text.length}).`;
  }
  if (/[\r\n]/.test(text)) return 'text ist ein Absatz ohne Zeilenumbrüche.';
  if (LINK.test(text)) return 'Keine Links oder Adressen schreiben.';
  if (BANNED.some((re) => re.test(text))) {
    return 'Der Text enthält eine verbotene Floskel oder Bürosprache.';
  }
  if (INJECTION_REMARK.test(text)) {
    return 'Sag nichts über Aufforderungen in Titeln, schreib nur deine Sätze.';
  }
  if (FORMATTING.test(text)) return 'Keine Liste und keine Formatierung.';
  const maxEmojis = tone === 'locker' ? 1 : 0;
  if ((text.match(EMOJI) ?? []).length > maxEmojis) return `Höchstens ${maxEmojis} Emojis.`;
  const values = find.facts.map((f) => f.value).join(' ');
  const known = numbersIn(values);
  const invented = [...numbersIn(text)].find((n) => !known.has(n));
  if (invented) return `Die Zahl ${invented} steht nicht im Faktenblatt.`;
  const clock = inventedClock(text, values.match(/\b\d{2}:\d{2}\b/g) ?? []);
  return clock ? `Die Uhrzeit „${clock}“ steht nicht im Faktenblatt.` : null;
}

export function validateHints(
  raw: unknown,
  finds: readonly Find[],
  tone: FriendTone
): StructuredValidation<HintVerdict[]> {
  const parsed = outputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.message };
  const handles = new Map(finds.map((find, i) => [handle(i), find]));
  const answers = new Map<Find, (typeof parsed.data.hints)[number]>();
  for (const entry of parsed.data.hints) {
    const find = handles.get(entry.find.trim());
    if (!find)
      return { ok: false, error: `Nutze nur die Kennungen ${[...handles.keys()].join(', ')}.` };
    if (answers.has(find)) return { ok: false, error: 'Jede Kennung nur einmal.' };
    answers.set(find, entry);
  }
  if ([...answers.values()].filter((a) => a.write).length > MAX_HINTS) {
    return { ok: false, error: `Höchstens ${MAX_HINTS} Funde mit write: true.` };
  }

  const verdicts: HintVerdict[] = [];
  for (const find of finds) {
    const entry = answers.get(find);
    const reason = entry?.reason.trim() || 'nicht bewertet';
    if (!entry?.write) {
      verdicts.push({ find, text: null, reason });
      continue;
    }
    const text = entry.text?.trim() ?? '';
    const error = textError(text, find, tone);
    if (error) return { ok: false, error };
    verdicts.push({ find, text, reason });
  }
  return { ok: true, value: verdicts };
}

/** Text, Leerzeile, Belegzeilen. Beides ist fremder Text oder nahe daran. */
export function composeHintMessage(text: string, find: Find): string {
  const evidence = find.evidence.map(({ label, url }) =>
    url ? `- [${escapeMarkdown(label)}](${safeUrl(url)})` : `- ${escapeMarkdown(label)}`
  );
  return [escapeMarkdown(text), evidence.join('\n')].filter(Boolean).join('\n\n');
}

const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    hints: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          find: { type: 'string', description: 'Kennung des Funds ohne Klammern, z. B. F1' },
          write: { type: 'boolean', description: 'true = Hinweis schreiben, false = schweigen' },
          text: {
            type: 'string',
            description: `Der Hinweis, höchstens ${HINT_MAX} Zeichen; weglassen beim Schweigen`,
          },
          reason: { type: 'string', description: 'Ein Satz, warum' },
        },
        required: ['find', 'write', 'reason'],
      },
    },
  },
  required: ['hints'],
};

export type HintGenerate = typeof aiObject<HintVerdict[]>;

export async function writeHints(
  input: HintPromptInput,
  today: string,
  generate: HintGenerate = aiObject
): Promise<HintVerdict[] | null> {
  const brief = getInternalFriendPrompt('assistenz-hinweise');
  if (!brief) {
    log.error('no internal brief friends/assistenz-hinweise.md — no hints');
    return null;
  }
  const started = Date.now();
  try {
    const result = await generate({
      lane: BRIEFING_LANE,
      pinned: BRIEFING_MODEL,
      system: withInstructionHierarchy(brief),
      prompt: hintPrompt(input, today),
      toolName: 'hinweise_abgeben',
      toolDescription: 'Gib je Fund an, ob du einen Hinweis schreibst, und den Text.',
      schema: TOOL_SCHEMA,
      validate: (raw) => validateHints(raw, input.finds, input.tone),
      temperature: 0.5,
      maxOutputTokens: 8000,
      timeoutMs: TIMEOUT_MS,
      attempts: 2,
      label: 'briefing:hints',
    });
    log.info(`hints finds=${input.finds.length} ok=${result.ok} ms=${Date.now() - started}`);
    return result.ok ? result.data : null;
  } catch (error) {
    log.warn(`hints failed: ${(error as Error).message}`);
    return null;
  }
}
