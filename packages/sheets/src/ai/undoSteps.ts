import { IUndoRedoService, type Injector } from '@univerjs/core';
import { type FUniver } from '@univerjs/presets';

/**
 * Starts counting the undo steps the active workbook gains from now on.
 *
 * Verified against @univerjs/core 1.5.2: every Facade command pushes its OWN
 * undo item — a batch of N operations is N+ steps, not one (grouping exists
 * only via `IUndoRedoService.beginUndoRedoGroup`, which the Facade does not
 * expose). The injector is a protected member of FUniver; reading it is the
 * only way to reach the service, so the cast is a deliberate boundary cast.
 * Returns a function yielding the steps gained so far (0 when unavailable).
 */
export function beginUndoCount(univerAPI: FUniver): () => number {
  try {
    const injector = (univerAPI as unknown as { _injector: Injector })._injector;
    const service = injector.get(IUndoRedoService);
    const unitId = univerAPI.getActiveWorkbook()?.getId();
    if (!unitId) return () => 0;
    const before = service.getUndoRedoStatus(unitId).undos;
    return () => Math.max(0, service.getUndoRedoStatus(unitId).undos - before);
  } catch {
    return () => 0;
  }
}
