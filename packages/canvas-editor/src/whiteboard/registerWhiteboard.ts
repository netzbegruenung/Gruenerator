import {
  registerBoardSectionKind,
  registerBuiltinBoardTools,
  registerConnectorKind,
  registerPenStrokeKind,
  registerStickyNoteKind,
  registerWhiteboardConfig,
} from '@ggraphic/editor/board';

let registered = false;

/**
 * Registers the whiteboard's kinds, tools and page template. The kinds carry state keys and
 * migrations, so this runs at module load, before any document is loaded (ggraphic
 * `DOCUMENT_VERSIONING.md`). Idempotent. The order is the toolbar's order.
 */
export function registerWhiteboard(): void {
  if (registered) return;
  registered = true;
  registerStickyNoteKind();
  registerPenStrokeKind();
  registerConnectorKind();
  registerBoardSectionKind();
  registerBuiltinBoardTools();
  registerWhiteboardConfig();
}

registerWhiteboard();
