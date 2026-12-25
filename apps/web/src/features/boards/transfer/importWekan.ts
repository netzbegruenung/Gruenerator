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
 * Wekan-Export (Board-Menü → „Board exportieren" → JSON, `_format:
 * 'wekan-board-1.0.0'`, siehe Wekan `models/exporter.js`) → Grünerator-Board.
 * Swimlanes fallen weg, Karten bleiben in ihrer Liste. Archivierte Listen wie
 * bei Trello: Karten darin kommen archiviert in die erste Spalte.
 */

/** Mongo-Datum: ISO-String oder Extended JSON `{ $date }`. */
const wekanDateSchema = z
  .union([z.string(), z.object({ $date: z.union([z.string(), z.number()]) })])
  .nullish()
  .transform((v) => (v && typeof v === 'object' ? new Date(v.$date).toISOString() : (v ?? null)));

const wekanBoardSchema = z.object({
  _format: z.string().startsWith('wekan-board'),
  _id: z.string().nullish(),
  title: z.string(),
  labels: z
    .array(z.object({ _id: z.string(), name: z.string().nullish(), color: z.string().nullish() }))
    .nullish(),
  lists: z.array(
    z.object({
      _id: z.string(),
      title: z.string(),
      archived: z.boolean().nullish(),
      sort: z.number().nullish(),
    })
  ),
  cards: z.array(
    z.object({
      _id: z.string(),
      title: z.string(),
      description: z.string().nullish(),
      listId: z.string(),
      archived: z.boolean().nullish(),
      sort: z.number().nullish(),
      dueAt: wekanDateSchema,
      createdAt: wekanDateSchema,
      labelIds: z.array(z.string()).nullish(),
      members: z.array(z.string()).nullish(),
      assignees: z.array(z.string()).nullish(),
    })
  ),
  checklists: z
    .array(
      z.object({
        _id: z.string(),
        cardId: z.string(),
        title: z.string(),
        sort: z.number().nullish(),
      })
    )
    .nullish(),
  checklistItems: z
    .array(
      z.object({
        _id: z.string(),
        checklistId: z.string(),
        title: z.string(),
        isFinished: z.boolean().nullish(),
        sort: z.number().nullish(),
      })
    )
    .nullish(),
  users: z
    .array(
      z.object({
        _id: z.string(),
        username: z.string().nullish(),
        profile: z.object({ fullname: z.string().nullish() }).nullish(),
      })
    )
    .nullish(),
});

type WekanBoard = z.infer<typeof wekanBoardSchema>;

export function looksLikeWekanExport(raw: unknown): boolean {
  return wekanBoardSchema.safeParse(raw).success;
}

export function parseWekanExport(raw: unknown, createdBy: string): ImportedBoard[] {
  const parsed = wekanBoardSchema.safeParse(raw);
  if (!parsed.success) throw new BoardImportError('Die Datei ist kein Wekan-Export.');
  return [
    {
      key: parsed.data._id ?? 'wekan',
      ...buildImportedBoard(toSource(parsed.data), 'wekan', createdBy),
    },
  ];
}

const bySort = (a: { sort?: number | null }, b: { sort?: number | null }) =>
  (a.sort ?? 0) - (b.sort ?? 0);

function toSource(board: WekanBoard): SourceBoard {
  const openLists = board.lists.filter((l) => !l.archived).sort(bySort);
  const openListIds = new Set(openLists.map((l) => l._id));
  const columns = openLists.length
    ? openLists.map((l) => ({ key: l._id, name: l.title }))
    : [{ key: 'archiv', name: 'Archiv' }];
  const fallbackColumn = columns[0].key;

  const userNames = new Map(
    (board.users ?? []).map((u) => [u._id, u.profile?.fullname || u.username || ''])
  );

  const itemsByChecklist = new Map<string, ChecklistGroup['items']>();
  for (const item of [...(board.checklistItems ?? [])].sort(bySort)) {
    itemsByChecklist.set(item.checklistId, [
      ...(itemsByChecklist.get(item.checklistId) ?? []),
      { id: `item-wekan-${item._id}`, text: item.title, done: !!item.isFinished },
    ]);
  }
  const checklistsByCard = new Map<string, ChecklistGroup[]>();
  for (const list of [...(board.checklists ?? [])].sort(bySort)) {
    checklistsByCard.set(list.cardId, [
      ...(checklistsByCard.get(list.cardId) ?? []),
      {
        id: `checklist-wekan-${list._id}`,
        title: list.title,
        items: itemsByChecklist.get(list._id) ?? [],
      },
    ]);
  }

  // Karten aus archivierten Listen hinter die der ersten Spalte (wie bei Trello).
  const listIndex = (id: string) => openLists.findIndex((l) => l._id === id);
  const sortKey = (card: WekanBoard['cards'][number]) =>
    openListIds.has(card.listId) ? [listIndex(card.listId), 0] : [0, 1];
  const cards = [...board.cards]
    .sort((a, b) => {
      const [ca, oa] = sortKey(a);
      const [cb, ob] = sortKey(b);
      return ca - cb || oa - ob || bySort(a, b);
    })
    .map((card) => {
      const inOpenList = openListIds.has(card.listId);
      const people = [...new Set([...(card.assignees ?? []), ...(card.members ?? [])])];
      return {
        key: card._id,
        columnKey: inOpenList ? card.listId : fallbackColumn,
        title: card.title,
        description: card.description,
        due: toLocalDay(card.dueAt),
        labelKeys: card.labelIds ?? [],
        assignees: people.flatMap((id) => {
          const name = userNames.get(id);
          return name ? [name] : [];
        }),
        archived: !!card.archived || !inOpenList,
        createdAt: card.createdAt,
        checklists: checklistsByCard.get(card._id),
      };
    });

  return {
    title: board.title,
    columns,
    labels: (board.labels ?? []).map((label) => ({
      key: label._id,
      name: label.name || label.color || 'Label',
      color: namedColor(label.color),
    })),
    cards,
  };
}
