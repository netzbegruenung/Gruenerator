import { z } from 'zod';

import {
  BoardImportError,
  buildImportedBoard,
  namedColor,
  toLocalDay,
  type ImportedBoard,
  type SourceBoard,
} from './buildBoard';

import type { ChecklistGroup } from '../types';

/**
 * Trello-Export (Board-Menü → „Drucken, exportieren und teilen" → „Als JSON
 * exportieren") → Grünerator-Board. Abgebildet wie Plankas `import-from-trello`:
 * offene Listen werden Spalten; Karten aus archivierten Listen kommen archiviert
 * in die erste Spalte.
 *
 * Nicht übernommen: Kommentare (der Export enthält nur die letzten Aktionen),
 * Anhänge, Custom Fields und Power-Ups.
 */

const trelloListSchema = z.object({
  id: z.string(),
  name: z.string(),
  closed: z.boolean().nullish(),
  pos: z.number().nullish(),
});

const trelloCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  desc: z.string().nullish(),
  closed: z.boolean().nullish(),
  idList: z.string(),
  pos: z.number().nullish(),
  due: z.string().nullish(),
  dueComplete: z.boolean().nullish(),
  idLabels: z.array(z.string()).nullish(),
  idMembers: z.array(z.string()).nullish(),
});

const trelloChecklistSchema = z.object({
  id: z.string(),
  name: z.string(),
  idCard: z.string(),
  pos: z.number().nullish(),
  checkItems: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        pos: z.number().nullish(),
        state: z.string().nullish(),
      })
    )
    .nullish(),
});

const trelloBoardSchema = z.object({
  id: z.string().nullish(),
  name: z.string(),
  lists: z.array(trelloListSchema),
  cards: z.array(trelloCardSchema),
  labels: z
    .array(z.object({ id: z.string(), name: z.string().nullish(), color: z.string().nullish() }))
    .nullish(),
  members: z
    .array(
      z.object({ id: z.string(), fullName: z.string().nullish(), username: z.string().nullish() })
    )
    .nullish(),
  checklists: z.array(trelloChecklistSchema).nullish(),
});

type TrelloBoard = z.infer<typeof trelloBoardSchema>;

export function looksLikeTrelloExport(raw: unknown): boolean {
  return trelloBoardSchema.safeParse(raw).success;
}

export function parseTrelloExport(raw: unknown, createdBy: string): ImportedBoard[] {
  const parsed = trelloBoardSchema.safeParse(raw);
  if (!parsed.success) throw new BoardImportError('Die Datei ist kein Trello-Export.');
  return [
    {
      key: parsed.data.id ?? 'trello',
      ...buildImportedBoard(toSource(parsed.data), 'trello', createdBy),
    },
  ];
}

const byPos = (a: { pos?: number | null }, b: { pos?: number | null }) =>
  (a.pos ?? 0) - (b.pos ?? 0);

/** Trello-Ids beginnen mit dem Anlegezeitpunkt in Sekunden (8 Hex-Zeichen). */
function createdAtFromId(id: string): string | null {
  const seconds = Number.parseInt(id.slice(0, 8), 16);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;
}

function toSource(board: TrelloBoard): SourceBoard {
  const openLists = board.lists.filter((l) => !l.closed).sort(byPos);
  const openListIds = new Set(openLists.map((l) => l.id));
  // Ohne offene Liste bräuchten Karten trotzdem eine Spalte.
  const columns = openLists.length
    ? openLists.map((l) => ({ key: l.id, name: l.name }))
    : [{ key: 'archiv', name: 'Archiv' }];
  const fallbackColumn = columns[0].key;

  const memberNames = new Map(
    (board.members ?? []).map((m) => [m.id, m.fullName || m.username || ''])
  );

  const checklistsByCard = new Map<string, ChecklistGroup[]>();
  for (const list of [...(board.checklists ?? [])].sort(byPos)) {
    const group: ChecklistGroup = {
      id: `checklist-trello-${list.id}`,
      title: list.name,
      items: [...(list.checkItems ?? [])].sort(byPos).map((item) => ({
        id: `item-trello-${item.id}`,
        text: item.name,
        done: item.state === 'complete',
      })),
    };
    checklistsByCard.set(list.idCard, [...(checklistsByCard.get(list.idCard) ?? []), group]);
  }

  // Karten aus archivierten Listen hinter die der Spalte: ihre `pos` stammt aus
  // einer anderen Liste und ist mit den übrigen nicht vergleichbar.
  const listIndex = (id: string) => openLists.findIndex((l) => l.id === id);
  const sortKey = (card: TrelloBoard['cards'][number]) =>
    openListIds.has(card.idList) ? [listIndex(card.idList), 0] : [0, 1];
  const cards = [...board.cards]
    .sort((a, b) => {
      const [ca, oa] = sortKey(a);
      const [cb, ob] = sortKey(b);
      return ca - cb || oa - ob || byPos(a, b);
    })
    .map((card) => {
      const inOpenList = openListIds.has(card.idList);
      return {
        key: card.id,
        columnKey: inOpenList ? card.idList : fallbackColumn,
        title: card.name,
        description: card.desc,
        due: toLocalDay(card.due),
        labelKeys: card.idLabels ?? [],
        assignees: (card.idMembers ?? []).flatMap((id) => {
          const name = memberNames.get(id);
          return name ? [name] : [];
        }),
        done: !!card.due && !!card.dueComplete,
        archived: !!card.closed || !inOpenList,
        createdAt: createdAtFromId(card.id),
        checklists: checklistsByCard.get(card.id),
      };
    });

  return {
    title: board.name,
    columns,
    labels: (board.labels ?? []).map((label) => ({
      key: label.id,
      // Trello erlaubt Labels ohne Namen, nur mit Farbe.
      name: label.name || label.color || 'Label',
      color: namedColor(label.color),
    })),
    cards,
  };
}
