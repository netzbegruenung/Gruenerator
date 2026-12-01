export { SheetsEditor, type SheetsEditorProps } from './components/SheetsEditor.js';
export { type SheetCurrentUser } from './lib/createUniverInstance.js';
export { attachYjsBridge, type AwarenessLike, type SheetsBridge } from './collab/bridge.js';
export {
  SHEET_YDOC_KEYS,
  SHEET_META_KEYS,
  SHEET_SCHEMA_VERSION,
  type SheetMutationEntry,
} from './lib/ydocSchema.js';
export { applySheetOperations } from './ai/applySheetOperations.js';
export { beginChatBatch, type ChatBatchTracker } from './ai/undoSteps.js';
export { serializeSheetContext } from './ai/serializeSheetContext.js';
export type { FUniver, IWorkbookData } from '@univerjs/presets';
export type { FWorkbook } from '@univerjs/preset-sheets-core';
