/**
 * Sticky notes written into a whiteboard from outside the editor (chat, MCP).
 *
 * A whiteboard is a ggraphic document with one page `configId: 'whiteboard'`. Its notes live
 * under `stickyNotes` (F0, `STICKY_STATE_KEY` of `@ggraphic/editor/board`), from document
 * version 4 on as one `Y.Map` per note. The write goes through the codec of `@ggraphic/core/ydoc`:
 * it reads the list and writes it back with the new notes appended, inside the caller's
 * transaction, and the codec diffs that into the structure, so only the new notes are written.
 * A note the open board adds at the same time merges instead of being overwritten (#5765 was a
 * write built from an earlier read; this one reads and writes in one transaction).
 */
import {
  YDOC_KEYS,
  mayWriteStructured,
  readStateKey,
  stateKeyClasses,
  writeStateKeys,
} from '@ggraphic/core/ydoc';
import { type WhiteboardNoteColor } from '@gruenerator/contracts';
import { CANVAS_HOST_COLLECTION_KEYS } from '@gruenerator/contracts/canvas-host-keys';
import * as Y from 'yjs';

import { assertCanvasDocumentWritable } from './canvasCodec.js';
import { createLogger } from './logger.js';

const log = createLogger('WhiteboardWrite');

const WHITEBOARD_CONFIG_ID = 'whiteboard';
const STICKY_KEY = 'stickyNotes';
/** The codec must know `stickyNotes` as a collection, or it writes the list as one plain value. */
const WHITEBOARD_CLASSES = stateKeyClasses([...CANVAS_HOST_COLLECTION_KEYS, STICKY_KEY]);

/** Size and placement of the editor's own notes (`NOTE_SIZE`, the reference page centre). */
const NOTE_SIZE = 200;
const GAP = 40;
const FIRST_CENTRE = { x: 960, y: 540 };
const DEFAULT_COLOR: WhiteboardNoteColor = 'yellow';

interface StickyNote {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  text: string;
}

export type AddWhiteboardNotesResult =
  { ok: true; ids: string[] } | { ok: false; reason: 'not_initialized' | 'not_whiteboard' };

function whiteboardState(doc: Y.Doc): Y.Map<unknown> | null {
  if (!doc.share.has(YDOC_KEYS.pagesById)) return null;
  for (const page of doc.getMap<unknown>(YDOC_KEYS.pagesById).values()) {
    if (page instanceof Y.Map && page.get(YDOC_KEYS.configId) === WHITEBOARD_CONFIG_ID) {
      const state: unknown = page.get(YDOC_KEYS.state);
      if (state instanceof Y.Map) return state;
    }
  }
  return null;
}

const isNote = (value: unknown): value is StickyNote =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as StickyNote).x === 'number' &&
  typeof (value as StickyNote).y === 'number';

/**
 * Append notes to the whiteboard page, each right of the previous one (the first right of the
 * last note there is, else at the reference centre). Inside the caller's transaction.
 * Throws `CanvasDocumentNewerError` for a document newer than this service.
 */
export function addWhiteboardNotes(
  doc: Y.Doc,
  notes: ReadonlyArray<{ text: string; color?: WhiteboardNoteColor | undefined }>
): AddWhiteboardNotesResult {
  const state = whiteboardState(doc);
  if (!state) {
    // A kanban board has its fields; a whiteboard nobody opened yet has nothing at all.
    const isKanban = doc.share.has('fields') && doc.getArray('fields').length > 0;
    return { ok: false, reason: isKanban ? 'not_whiteboard' : 'not_initialized' };
  }
  assertCanvasDocumentWritable(doc);

  const current = readStateKey(state, STICKY_KEY);
  const existing = Array.isArray(current) ? (current as unknown[]) : [];
  const last = existing.filter(isNote).at(-1);
  let x = last ? last.x + (last.width ?? NOTE_SIZE) / 2 + GAP + NOTE_SIZE / 2 : FIRST_CENTRE.x;
  const y = last ? last.y : FIRST_CENTRE.y;

  const added: StickyNote[] = notes.map((note) => {
    const next: StickyNote = {
      id: crypto.randomUUID(),
      x,
      y,
      width: NOTE_SIZE,
      height: NOTE_SIZE,
      color: note.color ?? DEFAULT_COLOR,
      text: note.text,
    };
    x += NOTE_SIZE + GAP;
    return next;
  });

  writeStateKeys(
    state,
    { [STICKY_KEY]: [...existing, ...added] },
    {
      classes: WHITEBOARD_CLASSES,
      lift: mayWriteStructured(doc),
      onPlainFallback: (fallback) =>
        log.warn(`whiteboard ${STICKY_KEY} written as plain value (${fallback.reason})`),
    }
  );
  return { ok: true, ids: added.map((n) => n.id) };
}
