/**
 * The memory block as the model reads it, and the numbering the `memory` tool
 * resolves `nr` against.
 *
 * The numbers are turn-local: they are positions in the list rendered for
 * this prompt — general instructions, general facts, then the project's
 * instructions and facts (Projekt-Gedächtnis) under their own heading. That keeps them short and
 * closed (the tool rejects a number it did not render) and free of the `[N]`
 * shape the citation system owns. Pure module — no IO — so the prompt shape is
 * pinned by a test rather than by a live turn.
 */
import type { TurnMemories } from './memoryRetrieval.js';
import type { UserMemoryRow } from '../../database/schema/index.js';
import type { MemoryKind } from '@gruenerator/contracts';

export interface RenderedMemory {
  nr: number;
  id: string;
  kind: MemoryKind;
  text: string;
  updatedAt: Date;
  /** Set for a project entry; null for a general one. */
  groupId: string | null;
}

export function numberMemories(turn: TurnMemories): RenderedMemory[] {
  const toRendered = (row: UserMemoryRow, nr: number): RenderedMemory => ({
    nr,
    id: row.id,
    kind: row.kind,
    text: row.text,
    updatedAt: row.updated_at,
    groupId: row.group_id ?? null,
  });
  const general = (r: UserMemoryRow) => r.group_id == null;
  const project = (r: UserMemoryRow) => r.group_id != null;
  // Same order as `renderMemoryLines` prints them, so Nr. counts down the page.
  const ordered = [
    ...turn.anweisungen.filter(general),
    ...turn.fakten.filter(general),
    ...turn.anweisungen.filter(project),
    ...turn.fakten.filter(project),
  ];
  return ordered.map((r, i) => toRendered(r, i + 1));
}

function germanDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

const line = (m: RenderedMemory): string => `Nr. ${m.nr} (${germanDate(m.updatedAt)}): ${m.text}`;

const KIND_LABEL: Record<MemoryKind, string> = { anweisung: 'Anweisung', fakt: 'Fakt' };

const projectLine = (m: RenderedMemory): string =>
  `Nr. ${m.nr} (${KIND_LABEL[m.kind]}, ${germanDate(m.updatedAt)}): ${m.text}`;

/**
 * The sections, without the surrounding header and rules — those are
 * added by `formatMemoryContext` in respondNode, which also wraps this text
 * as untrusted content (it is user-authored text entering the system prompt).
 * Project entries get their own heading after the general ones; instructions
 * among them hold like the general ones, but only in this project.
 * Empty string when there is nothing to show, so callers can test for it.
 */
export function renderMemoryLines(
  rendered: readonly RenderedMemory[],
  projectName: string | null = null
): string {
  const general = rendered.filter((m) => m.groupId === null);
  const project = rendered.filter((m) => m.groupId !== null);
  const anweisungen = general.filter((m) => m.kind === 'anweisung');
  const fakten = general.filter((m) => m.kind === 'fakt');
  const parts: string[] = [];
  if (anweisungen.length > 0) {
    parts.push(['### Dauerhafte Anweisungen', ...anweisungen.map(line)].join('\n'));
  }
  if (fakten.length > 0) {
    parts.push(['### Fakten zur Person', ...fakten.map(line)].join('\n'));
  }
  if (project.length > 0) {
    const heading = projectName
      ? `### Nur für das Projekt „${projectName}"`
      : '### Nur für dieses Projekt';
    parts.push([heading, ...project.map(projectLine)].join('\n'));
  }
  return parts.join('\n\n');
}
