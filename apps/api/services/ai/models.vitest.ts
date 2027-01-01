import { readdirSync, readFileSync } from 'node:fs';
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

const ROUTING_FILES = Array.from(
  new Set([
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
    // Die Agent-Editoren und der Default-Agent lesen das Modell aus dem Katalog
    // (und damit aus den Routen), nie als String.
    '../../apps/web/src/features/agents/AgentEditor.tsx',
    '../../apps/mobile/components/agentura/editor/agentEditorLogic.ts',
    '../../packages/shared/src/grueneratoren/agentFormState.ts',
    // Alles in routes/chat/agents/, das keine Tests sind (Werkzeuge, Pipelines
    // und der Lader nennen ein Modell nur über die Tabellen).
    ...readdirSync(resolve(API_ROOT, 'routes/chat/agents'))
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.vitest.ts'))
      .map((f) => `routes/chat/agents/${f}`),
  ])
);

/** Modellnamen, wie sie auf den Draht gehen. Wähler-IDs wie `'mistral-medium-3.5'`
 *  oder `'mistral-small-4'` sind keine und bleiben erlaubt (F0). */
const MODEL_NAME_LITERAL =
  /['"`](mistral-large-(?:4|latest)|mistral-small-(?:latest|3\.2[\w.-]*)|mistral-medium-(?:\d{4}|latest|3\.5-128b)|gemma-4-31b(?::\w+)?|gemma-4-31b-it|gemma4|mistral-5-[\w.-]+|Aleph-Alpha\/[\w.-]+|deepseek-[\w.-]+|glm-[\w.-]+)['"`]/;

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
