import { type BoardPreview, type MediathekOfficeItem } from '@gruenerator/contracts';

import { getContractsClient } from '../api/index.js';

import { deleteTextDocument } from './linkedArticle.js';

/**
 * A document, sheet, presentation or board in the Workplace library: the row
 * `GET /api/content/mediathek?office=1` returns. One owner per kind of
 * request, shared by web and app, so both delete and rename the same way.
 */
export type OfficeEntry = MediathekOfficeItem;

export const isBoardEntry = (entry: OfficeEntry) => entry.document_subtype === 'boards';
/** A canvas deck someone shared: it is a canvas, so it renames and deletes as one. */
export const isDeckEntry = (entry: OfficeEntry) => entry.document_subtype === 'canvas';

/**
 * Moves a document, deck or board to the Papierkorb; the status the server answered. A blog
 * article's document is refused with `LinkedArticleError`.
 */
export async function removeOfficeEntry(entry: OfficeEntry): Promise<number> {
  const client = getContractsClient();
  if (isBoardEntry(entry))
    return (await client.boards.deleteBoard({ params: { id: entry.id }, body: {} })).status;
  if (isDeckEntry(entry)) return (await client.canvas.remove({ params: { id: entry.id } })).status;
  return deleteTextDocument(entry.id);
}

/** Renames a document, deck or board; the status the server answered. */
export async function renameOfficeEntry(entry: OfficeEntry, title: string): Promise<number> {
  const client = getContractsClient();
  if (isBoardEntry(entry))
    return (await client.boards.updateBoard({ params: { id: entry.id }, body: { title } })).status;
  if (isDeckEntry(entry))
    return (await client.canvas.update({ params: { id: entry.id }, body: { title } })).status;
  return (await client.docs.updateDocument({ params: { id: entry.id }, body: { title } })).status;
}

/**
 * Type and card preview of a board entry, from the JSON its `content` carries
 * (written by Hocuspocus). Malformed content (a docs body on a former board
 * row) reads as a plain kanban without preview, as on web's board cards.
 */
export function officeBoardMeta(entry: OfficeEntry): {
  boardType: 'kanban' | 'whiteboard';
  preview: BoardPreview | null;
} {
  try {
    const parsed = JSON.parse(entry.content) as { board_type?: string; preview?: BoardPreview };
    return {
      boardType: parsed.board_type === 'whiteboard' ? 'whiteboard' : 'kanban',
      preview: parsed.preview ?? null,
    };
  } catch {
    return { boardType: 'kanban', preview: null };
  }
}
