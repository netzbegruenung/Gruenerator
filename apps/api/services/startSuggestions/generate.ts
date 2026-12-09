import { type StartSuggestion, startSuggestionKindSchema } from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { aiObject } from '../ai/generate.js';
import { BRIEFING_MODEL } from '../briefing/model.js';

import type { StructuredValidation } from '../ai/structuredParsing.js';
import type { CachedSuggestion, SourceItem, SuggestionSources } from './types.js';

const log = createLogger('startSuggestions');

const MIN_SUGGESTIONS = 3;
const MAX_SUGGESTIONS = 5;
/** One line in the 520 px menu at 15 px holds ~62 characters. The prompt asks for 60; the slack absorbs a near miss. */
const TEXT_MAX = 70;
const TIMEOUT_MS = 20_000;

type ValidatedSuggestion = StartSuggestion & { basedOn: string[] };

const CAPABILITIES =
  'Sharepics, Social-Media-Posts, Pressemitteilungen, Reden, Anträge, Aktionsideen, Flyer-Texte, Explainables (Erklärseiten in einfacher Sprache), Podcasts, Recherche in Notebooks und im Web';

const systemBase = (
  party: string
) => `Du schlägst einer Person von ${party} Einstiege für den Grünerator vor, einen KI-Assistenten für politische Arbeit. Die Vorschläge stehen unter dem Eingabefeld der Startseite; ein Klick setzt den Text ins Eingabefeld.

Regeln:
- 3 bis 5 Vorschläge, jeder höchstens 60 Zeichen (eine Zeile im Menü).
- Jeder Vorschlag ist ein fertiger Auftrag an den Grünerator in der Du-Form, im Imperativ oder als Frage („Schreib …", „Erstelle ein Sharepic …", „Was sagt …?").
- Jeder Vorschlag knüpft erkennbar an die Quellen an und nennt in basedOn die Kurz-Ids (c1, d1, m1 …), auf denen er beruht.
- kind: "image" für Sharepics und Bilder, "research" für Recherche und Fragen, sonst "text".
- Nur diese Fähigkeiten: ${CAPABILITIES}.
- Keine Namen, Zahlen, Daten oder Beschlüsse, die nicht wörtlich in den Quellen stehen.
- Keine zwei Vorschläge zur selben Quelle mit derselben Art; lieber verschiedene Themen.
- Keine Floskeln, keine Emojis.`;

const SYSTEM_DE = systemBase('Bündnis 90/Die Grünen');
const SYSTEM_AT = `${systemBase('Die Grünen in Österreich')}

## LÄNDERKONTEXT: ÖSTERREICH
Die Person arbeitet bei den Grünen in Österreich. Verwende österreichische Begriffe (Gemeinderat statt Stadtrat, Bezirk, Landtag, Nationalrat) und keine deutschen Gremien.`;

const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      description: '3–5 Vorschläge',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Der Auftrag, höchstens 60 Zeichen' },
          kind: { type: 'string', enum: ['image', 'text', 'research'] },
          basedOn: {
            type: 'array',
            items: { type: 'string' },
            description: 'Kurz-Ids der Quellen',
          },
        },
        required: ['text', 'kind', 'basedOn'],
      },
    },
  },
  required: ['suggestions'],
};

const KIND_LABEL: Record<SourceItem['kind'], string> = {
  chat: 'Chat',
  document: 'Dokument',
  memory: 'Erinnerung',
};

function cell(value: string): string {
  return value.replace(/[|\n]/g, ' ').trim() || '–';
}

export function systemPromptFor(locale: SuggestionSources['locale']): string {
  return locale === 'de-AT' ? SYSTEM_AT : SYSTEM_DE;
}

export function suggestionsPrompt(s: SuggestionSources): string {
  const rows = s.items.map(
    (i) => `${i.ref} | ${KIND_LABEL[i.kind]} | ${cell(i.title ?? '')} | ${cell(i.excerpt)}`
  );
  return ['Quellen (ref | Art | Titel | Auszug):', ...rows].join('\n');
}

export function validateSuggestions(
  input: unknown,
  refs: ReadonlySet<string>
): StructuredValidation<ValidatedSuggestion[]> {
  const list = (input as { suggestions?: unknown } | null)?.suggestions;
  if (!Array.isArray(list)) return { ok: false, error: 'suggestions muss eine Liste sein' };
  if (list.length < MIN_SUGGESTIONS || list.length > MAX_SUGGESTIONS) {
    return {
      ok: false,
      error: `Bitte ${MIN_SUGGESTIONS} bis ${MAX_SUGGESTIONS} Vorschläge, nicht ${list.length}`,
    };
  }
  const seen = new Set<string>();
  const value: ValidatedSuggestion[] = [];
  for (const [index, raw] of list.entries()) {
    const entry = raw as { text?: unknown; kind?: unknown; basedOn?: unknown } | null;
    const n = index + 1;
    const text = typeof entry?.text === 'string' ? entry.text.trim() : '';
    if (!text) return { ok: false, error: `Vorschlag ${n}: text fehlt` };
    if (text.length > TEXT_MAX) return { ok: false, error: `Vorschlag ${n}: höchstens 60 Zeichen` };
    const kind = startSuggestionKindSchema.safeParse(entry?.kind);
    if (!kind.success)
      return { ok: false, error: `Vorschlag ${n}: kind muss image, text oder research sein` };
    const basedOn = Array.isArray(entry?.basedOn)
      ? entry.basedOn.filter((r): r is string => typeof r === 'string')
      : [];
    if (basedOn.length === 0) return { ok: false, error: `Vorschlag ${n}: basedOn fehlt` };
    const unknown = basedOn.find((r) => !refs.has(r));
    if (unknown) return { ok: false, error: `Vorschlag ${n}: unbekannte Quelle ${unknown}` };
    const key = text.toLowerCase();
    if (seen.has(key)) return { ok: false, error: `Vorschlag ${n} ist doppelt` };
    seen.add(key);
    value.push({ text, kind: kind.data, basedOn });
  }
  return { ok: true, value };
}

/** One model call. `null` when it fails or every attempt is rejected — never throws. */
export async function generateSuggestions(
  s: SuggestionSources
): Promise<CachedSuggestion[] | null> {
  const byRef = new Map(s.items.map((i) => [i.ref, i]));
  const refs = new Set(byRef.keys());
  const started = Date.now();
  try {
    const result = await aiObject<ValidatedSuggestion[]>({
      lane: 'start_suggestions',
      pinned: BRIEFING_MODEL,
      system: systemPromptFor(s.locale),
      prompt: suggestionsPrompt(s),
      toolName: 'startvorschlaege_abgeben',
      toolDescription: 'Gib 3–5 persönliche Vorschläge für die Startseite ab.',
      schema: TOOL_SCHEMA,
      validate: (input) => validateSuggestions(input, refs),
      temperature: 0.6,
      timeoutMs: TIMEOUT_MS,
      attempts: 2,
      label: 'start_suggestions',
    });
    log.info(
      `start suggestions user=${s.userId} ok=${result.ok} sources=${s.items.length} ms=${Date.now() - started}`
    );
    if (!result.ok) return null;
    return result.data.map(({ text, kind, basedOn }) => ({
      text,
      kind,
      sources: basedOn.flatMap((ref) => {
        const item = byRef.get(ref);
        return item ? [{ kind: item.kind, id: item.id }] : [];
      }),
    }));
  } catch (error) {
    log.warn(`start suggestions failed user=${s.userId}: ${(error as Error).message}`);
    return null;
  }
}
