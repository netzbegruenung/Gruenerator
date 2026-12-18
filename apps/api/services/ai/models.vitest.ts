import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Routing nennt Modelle über `models.ts` / `gemmaHosts.ts`, nie als String.
 *
 * Der Wächter liest den Quelltext, weil das Kaputte eine einzelne Zeile ist,
 * die kein Typcheck sieht: ein hart notierter Modellname überlebt den nächsten
 * Modell- oder Hostwechsel als 404 oder als stilles Weiterlaufen auf dem alten
 * Modell. Kommentare zählen nicht.
 */
const API_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const ROUTING_FILES = [
  'services/ai/lanes.ts',
  'services/ai/intermediateLanes.ts',
  'services/ai/providers.ts',
  'services/ai/modelSiblings.ts',
  'services/ai/generate.ts',
  'routes/chat/agents/providers.ts',
  'routes/chat/agents/autoPolicy.ts',
  'routes/docs/aiController.ts',
  'services/research/deepAgent/models.ts',
  'services/briefing/model.ts',
  'services/friends/model.ts',
  'services/sharepicCreator/draftAgent.ts',
];

/** Modellnamen, wie sie auf den Draht gehen. Wähler-IDs wie `'mistral-medium-3.5'`
 *  oder `'mistral-small-4'` sind keine und bleiben erlaubt (F0). */
const MODEL_NAME_LITERAL =
  /['"`](mistral-large-(?:4|latest)|mistral-small-(?:latest|3\.2[\w.-]*)|mistral-medium-(?:\d{4}|latest|3\.5-128b)|gemma-4-31b(?::\w+)?|gemma-4-31b-it|gemma4|deepseek-[\w.-]+|glm-[\w.-]+)['"`]/;

function codeLines(source: string): { line: number; text: string }[] {
  const withoutBlockComments = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  return withoutBlockComments
    .split('\n')
    .map((text, i) => ({ line: i + 1, text: text.replace(/\/\/.*$/, '') }));
}

describe('model catalog', () => {
  it.each(ROUTING_FILES)('%s names models only through the catalog', (file) => {
    const source = readFileSync(resolve(API_ROOT, file), 'utf8');
    const hits = codeLines(source)
      .filter(({ text }) => MODEL_NAME_LITERAL.test(text))
      .map(({ line, text }) => `${file}:${line}: ${text.trim()}`);
    expect(hits).toEqual([]);
  });
});
