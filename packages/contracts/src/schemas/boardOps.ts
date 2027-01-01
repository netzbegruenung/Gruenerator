/**
 * Changes to a board as a list of operations — the one write path for every writer that is
 * not the web board itself (chat, MCP). Hocuspocus applies them to the live Y.Doc
 * (`POST /internal/board/:id/ops`, logic `applyBoardOps` in `@gruenerator/shared/utils`):
 * all operations run on a copy first, and nothing is written unless every one of them fits,
 * because Yjs has no rollback.
 *
 * Columns are addressed by id or (case-insensitive) name, as the person names them in
 * chat; cards by their row id.
 */
import { z } from 'zod';

import { fieldTypeSchema, viewLayoutSchema } from './boards.js';

export const BOARD_OPS_MAX = 50;
const name = z.string().trim().min(1).max(80);
/** A card, by its row id from `get_cards`. */
const cardId = z.string().trim().min(1).max(120);
/** A column (option of the status field), by id or name. */
const column = z.string().trim().min(1).max(120);

export const boardOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add_column'), name }),
  /**
   * A new field at the end; `options` only for select fields. No `checklist`: the checklist
   * lives in the one built-in field (`field-checklist`).
   */
  z.object({
    op: z.literal('add_field'),
    name,
    fieldType: fieldTypeSchema.exclude(['checklist']),
    options: z.array(name).max(50).optional(),
  }),
  /** A new view, set up as the web board's „Ansicht hinzufügen“. */
  z.object({ op: z.literal('add_view'), layout: viewLayoutSchema, name: name.optional() }),
  /** `color` must be one of `BOARD_COLUMN_COLORS` (`@gruenerator/shared/utils`). */
  z.object({
    op: z.literal('update_column'),
    column,
    name: name.optional(),
    color: z.string().optional(),
  }),
  /** 0-based, clamped to the column count. */
  z.object({ op: z.literal('move_column'), column, position: z.number().int() }),
  /** Make one column the done column; `null` leaves the board without one. */
  z.object({ op: z.literal('set_done_column'), column: column.nullable() }),
  /** A column with cards needs `moveCardsTo`, else the list is refused with `not_empty`. */
  z.object({ op: z.literal('delete_column'), column, moveCardsTo: column.optional() }),
  /** Hidden from the board, as „Archivieren" in the web board (`row.archivedAt`). */
  z.object({ op: z.literal('archive_card'), cardId }),
  z.object({ op: z.literal('restore_card'), cardId }),
  /** Removes the row; comments and history stay until the board is purged. */
  z.object({ op: z.literal('delete_card'), cardId }),
  /** Labels by id or name; a missing name becomes a new label (not with `remove`). */
  z.object({
    op: z.literal('set_labels'),
    cardId,
    labels: z.array(name).max(20),
    mode: z.enum(['add', 'replace', 'remove']),
  }),
  /** Into the checklist of that title (created if missing), else the card's first one. */
  z.object({
    op: z.literal('add_checklist_item'),
    cardId,
    text: z.string().trim().min(1).max(500),
    checklist: name.optional(),
  }),
  z.object({
    op: z.literal('set_checklist_item'),
    cardId,
    itemId: cardId,
    done: z.boolean().optional(),
    text: z.string().trim().min(1).max(500).optional(),
  }),
  /** `title` is resolved by the API from the person's documents, never taken from a model. */
  z.object({
    op: z.literal('link_document'),
    cardId,
    documentId: cardId,
    title: z.string().trim().min(1).max(300),
  }),
  z.object({ op: z.literal('unlink_document'), cardId, documentId: cardId }),
]);
export type BoardOp = z.infer<typeof boardOpSchema>;

export const boardOpsBodySchema = z.object({
  ops: z.array(boardOpSchema).min(1).max(BOARD_OPS_MAX),
  userId: z.string(),
});
export type BoardOpsBody = z.infer<typeof boardOpsBodySchema>;

/** One sentence per applied operation, written for the person. */
export const boardOpResultSchema = z.object({
  op: z.string(),
  note: z.string(),
  id: z.string().optional(),
});
export type BoardOpResult = z.infer<typeof boardOpResultSchema>;

/** Why a list was refused; nothing was written. */
export const boardOpRefusalCodeSchema = z.enum([
  'unknown_card',
  'unknown_column',
  'not_empty',
  'invalid',
]);
export type BoardOpRefusalCode = z.infer<typeof boardOpRefusalCodeSchema>;

/**
 * Colour ids of a whiteboard sticky note — `STICKY_COLORS` of `@ggraphic/editor/board`, stored
 * in documents (F0). The first is the editor's default.
 */
export const WHITEBOARD_NOTE_COLORS = [
  'yellow',
  'peach',
  'pink',
  'green',
  'blue',
  'purple',
  'white',
] as const;
export type WhiteboardNoteColor = (typeof WHITEBOARD_NOTE_COLORS)[number];

export const WHITEBOARD_NOTES_MAX = 20;

/** Sticky notes to append to a whiteboard (Hocuspocus `POST /internal/board/:id/whiteboard-notes`). */
export const whiteboardNotesBodySchema = z.object({
  notes: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(2000),
        color: z.enum(WHITEBOARD_NOTE_COLORS).optional(),
      })
    )
    .min(1)
    .max(WHITEBOARD_NOTES_MAX),
});
export type WhiteboardNotesBody = z.infer<typeof whiteboardNotesBodySchema>;
