export interface KanbanDragHarness {
  /** Column changes so far. */
  changes: number;
  errors: string[];
}

declare global {
  interface Window {
    __kanbanDragHarness?: KanbanDragHarness;
  }
}
