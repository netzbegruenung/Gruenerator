/**
 * Changes to a board as a list of operations — the one write path for every writer that is
 * not the web board itself (chat, MCP). Hocuspocus applies them to the live Y.Doc
 * (`POST /internal/board/:id/ops`, logic `applyBoardOps` in `@gruenerator/shared/utils`):
 * all operations run on a copy first, and nothing is written unless every one of them fits,
 * because Yjs has no rollback.
 *
 * Columns, labels and cards are addressed by id or (case-insensitive) name, as the person
 * names them in chat.
 */
import { z } from 'zod';

export const BOARD_OPS_MAX = 50;
const name = z.string().trim().min(1).max(80);

export const boardOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add_column'), name }),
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
