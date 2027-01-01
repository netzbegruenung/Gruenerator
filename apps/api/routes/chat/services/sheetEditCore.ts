/**
 * Planen und Einreihen einer Tabellen-Änderung — der eine Weg, den der
 * Schnellweg (`edit_sheet`-Intent) und das Loop-Werkzeug `edit_sheet` teilen.
 */
import { checkDocumentWriteAccess } from '../../../services/docs/documentAccess.js';
import {
  existingSheetsOf,
  type FileTable,
  planReplaceFromFile,
} from '../../../services/sheets/sheetFromFile.js';
import {
  formatSheetAsContext,
  loadSheetState,
} from '../../../services/sheets/SheetGenerationService.js';
import { queueSheetOps } from '../../../services/sheets/sheetOpsQueueService.js';
import { createLogger } from '../../../utils/logger.js';
import { generateSheetOperations } from '../../sheets/sheetAiService.js';

import { describeEditorOpsForPeople, planEditorOps } from './editorOpsCore.js';

import type { SheetOperation } from '@gruenerator/contracts';

const log = createLogger('SheetEditCore');

/** Ops, die Inhalt entfernen — sie laufen erst nach Zustimmung (confirmGate). */
const DESTRUCTIVE_SHEET_OPS = new Set([
  'delete_rows',
  'delete_columns',
  'clear_range',
  'delete_sheet',
]);

/** Höchstens so viele Ops nimmt Hocuspocus je Stapel an (`MAX_SHEET_OPS_PER_BATCH`). */
const OPS_PER_BATCH = 50;

export type SheetEditOutcome =
  | {
      status: 'queued';
      title: string;
      summary: string;
      live: boolean;
      operationCount: number;
      /** Nur beim Ersetzen aus einer Datei: Blätter des Ziels, die stehen blieben. */
      untouched?: string[];
    }
  | { status: 'needs_confirmation'; title: string; summary: string }
  | { status: 'failed'; message: string };

export async function planAndQueueSheetEdit(opts: {
  sheetId: string;
  userId: string;
  instruction: string;
  /** false: Löschungen werden geplant, aber nicht eingereiht. */
  destructiveAllowed: boolean;
  /** Gesetzt: der Inhalt wird durch diese Datei ersetzt — ohne Planer, Zelle für Zelle. */
  file?: { name: string; table: FileTable } | null;
}): Promise<SheetEditOutcome> {
  const { sheetId, userId, instruction } = opts;
  if (!(await checkDocumentWriteAccess(sheetId, userId))) {
    return { status: 'failed', message: 'Du hast keine Bearbeitungsrechte für diese Tabelle.' };
  }
  const state = await loadSheetState(sheetId, userId);
  if (!state) {
    return {
      status: 'failed',
      message: 'Ich konnte die Tabelle nicht finden — vielleicht wurde sie gelöscht.',
    };
  }

  let operations: SheetOperation[];
  let untouched: string[] = [];
  let summary: string;
  if (opts.file) {
    const plan = planReplaceFromFile(opts.file.table, existingSheetsOf(state));
    operations = plan.operations;
    untouched = plan.untouched;
    summary = `Inhalt durch „${opts.file.name}" ersetzt`;
  } else {
    const planned = await planEditorOps({
      log,
      logLabel: '[SheetEdit]',
      plan: () =>
        generateSheetOperations({
          userPrompt: instruction,
          sheetContext: formatSheetAsContext(state),
          referenceContent: null,
        }),
    });
    if (!planned.ok) {
      return {
        status: 'failed',
        message:
          planned.reason === 'planning_failed'
            ? 'Die Änderung an der Tabelle konnte nicht geplant werden. Versuch es bitte noch einmal.'
            : 'Ich konnte daraus keine konkrete Tabellen-Änderung ableiten. Beschreib bitte genauer, was sich ändern soll.',
      };
    }
    operations = planned.operations;
    summary = describeEditorOpsForPeople(planned.operations);
  }
  if (!opts.destructiveAllowed && operations.some((op) => DESTRUCTIVE_SHEET_OPS.has(op.type))) {
    return { status: 'needs_confirmation', title: state.title, summary };
  }

  try {
    // In Stapeln, der Reihe nach: der Editor wendet sie in derselben Reihenfolge an.
    let live = false;
    for (let start = 0; start < operations.length; start += OPS_PER_BATCH) {
      const batch = operations.slice(start, start + OPS_PER_BATCH);
      ({ live } = await queueSheetOps(sheetId, batch, summary));
    }
    return {
      status: 'queued',
      title: state.title,
      summary,
      live,
      operationCount: operations.length,
      ...(untouched.length > 0 && { untouched }),
    };
  } catch (err) {
    log.error(`[SheetEdit] queueing ${operations.length} op(s) for ${sheetId} failed: ${err}`);
    return {
      status: 'failed',
      message:
        'Die Änderung konnte nicht an die Tabelle übergeben werden. Versuch es bitte gleich noch einmal.',
    };
  }
}

export function queuedSheetEditText(outcome: {
  title: string;
  summary: string;
  live: boolean;
}): string {
  return outcome.live
    ? `Die Änderung an **"${outcome.title}"** ist eingetragen (${outcome.summary}) und erscheint gleich in der geöffneten Tabelle.`
    : `Die Änderung an **"${outcome.title}"** ist eingetragen (${outcome.summary}). Sie wird angewendet, sobald du die Tabelle öffnest.`;
}
