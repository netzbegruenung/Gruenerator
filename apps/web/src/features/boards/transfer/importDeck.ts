import { z } from 'zod';

import {
  BoardImportError,
  buildImportedBoard,
  toLocalDay,
  type ImportedBoard,
  type SourceCard,
} from './buildBoard';

/**
 * Nextcloud-Deck-Export → Grünerator-Board.
 *
 * Gelesen wird die Datei aus Deck „Board exportieren" (`{ boards: [...] }`, Stacks
 * als Objekt nach Id) und ein einzelnes Board aus der Deck-REST-API (Stacks als
 * Liste). Nur die Felder, die das Board abbilden kann, sind im Schema; alles
 * andere (ACL, ETags, Sessions) wird ignoriert.
 *
 * Nicht übernommen: Kommentare und Anhänge (stehen nicht im Export, nur ihre
 * Anzahl) sowie die Freigaben — Nextcloud-Konten sind keine Grünerator-Profile.
 * Zuständige kommen deshalb als Namen ohne Profil-Id an.
 */

const deckLabelSchema = z.object({
  id: z.number(),
  title: z.string(),
  color: z.string().nullish(),
});

const deckParticipantSchema = z.union([
  z.string(),
  z.object({ uid: z.string().nullish(), displayname: z.string().nullish() }),
]);

const deckCardSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullish(),
  order: z.number().nullish(),
  archived: z.boolean().nullish(),
  done: z.string().nullish(),
  duedate: z.string().nullish(),
  deletedAt: z.number().nullish(),
  createdAt: z.number().nullish(),
  labels: z.array(deckLabelSchema).nullish(),
  assignedUsers: z.array(z.object({ participant: deckParticipantSchema })).nullish(),
});

const deckStackSchema = z.object({
  id: z.number(),
  title: z.string(),
  order: z.number().nullish(),
  deletedAt: z.number().nullish(),
  cards: z.array(deckCardSchema).nullish(),
});

const deckBoardSchema = z.object({
  id: z.number().nullish(),
  title: z.string(),
  labels: z.array(deckLabelSchema).nullish(),
  stacks: z.union([z.array(deckStackSchema), z.record(z.string(), deckStackSchema)]),
});

const deckFileSchema = z.union([
  z.object({ boards: z.array(deckBoardSchema).min(1) }),
  deckBoardSchema,
]);

type DeckBoard = z.infer<typeof deckBoardSchema>;
type DeckCard = z.infer<typeof deckCardSchema>;

/** `JSON.parse`-Ergebnis einer Deck-Exportdatei → ein Eintrag je Board. */
export function parseNextcloudDeckExport(raw: unknown, createdBy: string): ImportedBoard[] {
  const parsed = deckFileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new BoardImportError('Die Datei ist kein Nextcloud-Deck-Export.');
  }
  const boards = 'boards' in parsed.data ? parsed.data.boards : [parsed.data];
  return boards.map((board, i) => ({
    key: String(board.id ?? `pos-${i}`),
    ...buildImportedBoard(toSource(board), 'deck', createdBy),
  }));
}

/** Schneller Formcheck für die Erkennung im Dialog, ohne Fehlermeldung. */
export function looksLikeDeckExport(raw: unknown): boolean {
  return deckFileSchema.safeParse(raw).success;
}

const notDeleted = (item: { deletedAt?: number | null }) => !item.deletedAt;
const byOrder = (
  a: { order?: number | null; id: number },
  b: { order?: number | null; id: number }
) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id;

function deckColor(color: string | null | undefined): string | null {
  return color && /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : null;
}

function assigneeNames(card: DeckCard): string[] {
  return (card.assignedUsers ?? []).flatMap(({ participant }) => {
    const name =
      typeof participant === 'string' ? participant : participant.displayname || participant.uid;
    return name ? [name] : [];
  });
}

function toSource(board: DeckBoard) {
  const stacks = (Array.isArray(board.stacks) ? board.stacks : Object.values(board.stacks))
    .filter(notDeleted)
    .sort(byOrder);

  const cards: SourceCard[] = stacks.flatMap((stack) =>
    (stack.cards ?? [])
      .filter(notDeleted)
      .sort(byOrder)
      .map((card) => ({
        key: String(card.id),
        columnKey: String(stack.id),
        title: card.title,
        description: card.description,
        due: toLocalDay(card.duedate),
        labelKeys: (card.labels ?? []).map((l) => String(l.id)),
        assignees: assigneeNames(card),
        done: !!card.done,
        archived: !!card.archived,
        createdAt: card.createdAt ? new Date(card.createdAt * 1000).toISOString() : null,
      }))
  );

  return {
    title: board.title,
    columns: stacks.map((stack) => ({ key: String(stack.id), name: stack.title })),
    labels: (board.labels ?? []).map((label) => ({
      key: String(label.id),
      name: label.title,
      color: deckColor(label.color),
    })),
    cards,
  };
}
