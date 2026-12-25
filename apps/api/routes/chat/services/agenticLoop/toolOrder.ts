/**
 * Die Reihenfolge, in der der Werkzeugkatalog beim Anbieter ankommt.
 *
 * Das AI SDK serialisiert `tools` in der Einfügereihenfolge des Objekts. Die
 * Werkzeuge entstehen aber hintereinander hinter Bedingungen (`toolCatalog.ts`),
 * und was ein Turn zusätzlich braucht (Bildansicht, Anhang, Erstellwerkzeuge,
 * ein Konnektor, `rezept_laden`) landet damit mitten zwischen den immer
 * vorhandenen. Der Präfix-Cache des Anbieters (Melious/vLLM) greift aber nur
 * bis zur ersten abweichenden Stelle: gemessen 15,5k von 15,5k Tokens aus dem
 * Cache bei gleichem Satz, ~5,2k bei einem anderen.
 *
 * Deshalb werden die Namen hier einmal, am Ende der Montage, nach Stufen
 * geordnet: erst der feste Kern in fester Reihenfolge, dann der übrige native
 * Satz, dann die zurückstellbaren Gruppen samt Ladern, zuletzt die Konnektoren
 * — jede Stufe alphabetisch. Was ein Turn dazutut, verschiebt so nur den Rest
 * hinter sich, nie den Kern davor.
 */
import { type ToolSet } from 'ai';

import { DEFERRABLE_GROUPS } from './toolScope.js';

/**
 * Immer vorhandene, grosse Werkzeuge in fester Reihenfolge. Namen, die ein
 * Turn nicht montiert, werden übersprungen; die Liste ist ein Vorrang, keine
 * Zusage.
 */
export const STABLE_CORE_TOOLS = [
  'gruenerator_search',
  'web_search',
  'bundestag',
  'landtag',
  'briefing_lesen',
  'gruenerator_examples_search',
  'summarize',
] as const;

const DEFERRABLE_NAMES: ReadonlySet<string> = new Set(
  DEFERRABLE_GROUPS.flatMap((g) => [...(g.tools as readonly string[]), g.loaderTool])
);

function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Die Namen in der Reihenfolge, in der sie an den Anbieter gehen sollen. */
export function orderedToolNames(
  names: readonly string[],
  mcpToolNames: ReadonlySet<string> = new Set()
): string[] {
  const present = new Set(names);
  const core = STABLE_CORE_TOOLS.filter((n) => present.has(n));
  const coreSet: ReadonlySet<string> = new Set(core);
  const rest = names.filter((n) => !coreSet.has(n));
  const tier = (n: string): number => (mcpToolNames.has(n) ? 3 : DEFERRABLE_NAMES.has(n) ? 2 : 1);
  return [...core, ...[...rest].sort((a, b) => tier(a) - tier(b) || byName(a, b))];
}

/** Dasselbe Werkzeug-Objekt, nur in stabiler Einfügereihenfolge. */
export function orderToolRecord(tools: ToolSet, mcpToolNames?: ReadonlySet<string>): ToolSet {
  const ordered: ToolSet = {};
  for (const name of orderedToolNames(Object.keys(tools), mcpToolNames)) {
    ordered[name] = tools[name];
  }
  return ordered;
}
