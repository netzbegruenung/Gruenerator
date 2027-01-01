import type { BoardSection, Connector, PenStroke, StickyNote } from '@ggraphic/editor/board';

/**
 * The whiteboard kinds' lists. Since @ggraphic/editor alpha.20 they are host element kinds, so
 * `BaseCanvasState` requires them on every canvas state. Sharepic and deck templates never fill
 * them (only a whiteboard page does, see `src/whiteboard/`), but their initial states do carry
 * the lists as `[]` (`carryInstanceState`, or set explicitly), so the type states what is there.
 */
export interface BoardListState {
  stickyNotes: StickyNote[];
  penStrokes: PenStroke[];
  connectors: Connector[];
  boardSections: BoardSection[];
}
