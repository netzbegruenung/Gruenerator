import { CommandType, ICommandService, IUndoRedoService, type Injector } from '@univerjs/core';
import { type FUniver } from '@univerjs/presets';

export interface ChatBatchTracker {
  /** Undo steps the active workbook gained since the tracker began; 0 when unavailable. */
  steps: () => number;
  /**
   * Calls `onChange` once for the first change after the batch that is not the
   * batch's own: a command the person runs, or any change from a collab peer.
   * Selection operations and local formula recalculation do not count.
   * Returns the unsubscribe.
   */
  watchForeignChanges: (onChange: () => void) => () => void;
}

const NOOP_TRACKER: ChatBatchTracker = { steps: () => 0, watchForeignChanges: () => () => {} };

/**
 * Tracks one chat batch for „Rückgängig“ and the keep-on-foreign-change rule.
 *
 * Verified against @univerjs/core 1.5.2: every Facade command pushes its OWN
 * undo item — a batch of N operations is N+ steps, not one (grouping exists
 * only via `IUndoRedoService.beginUndoRedoGroup`, which the Facade does not
 * expose). The injector is a protected member of FUniver; reading it is the
 * only way to reach the services, so the cast is a deliberate boundary cast
 * (`undoSteps.univer.test.ts` runs it against the installed Univer). Call
 * `steps()` right after the batch resolved, with no other work in between.
 */
export function beginChatBatch(univerAPI: FUniver): ChatBatchTracker {
  try {
    const injector = (univerAPI as unknown as { _injector: Injector })._injector;
    const undoRedo = injector.get(IUndoRedoService);
    const commands = injector.get(ICommandService);
    const unitId = univerAPI.getActiveWorkbook()?.getId();
    if (!unitId) return NOOP_TRACKER;
    const before = undoRedo.getUndoRedoStatus(unitId).undos;
    return {
      steps: () => Math.max(0, undoRedo.getUndoRedoStatus(unitId).undos - before),
      watchForeignChanges: (onChange) => {
        let fired = false;
        const sub = commands.onCommandExecuted((info, options) => {
          const foreign = options?.fromCollab === true || info.type === CommandType.COMMAND;
          if (!foreign || fired) return;
          fired = true;
          onChange();
        });
        return () => sub.dispose();
      },
    };
  } catch {
    return NOOP_TRACKER;
  }
}
