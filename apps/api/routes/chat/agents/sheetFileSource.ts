/**
 * Die Tabellendatei, die `create_sheet`/`edit_sheet` mit `datei` meinen: zuerst
 * ein Anhang dieses Turns (seine Bytes stehen erst nach dem Turn in der
 * Datenbank), sonst einer aus einem früheren Turn des Gesprächs.
 */
import { type FileTable, readTableFile } from '../../../services/sheets/sheetFromFile.js';
import { createLogger } from '../../../utils/logger.js';
import { getThreadTabularFiles } from '../services/attachmentPersistenceService.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('SheetFileSource');

export const DATEI_FIELD_DESCRIPTION =
  'Name einer angehängten Tabellendatei (Excel, CSV, ODS) aus diesem Gespräch. Gesetzt: die Zellen werden direkt aus der Datei übernommen, nichts wird abgetippt.';

interface Candidate {
  name: string;
  mimeType: string;
  data: string;
}

export type SheetFileResult =
  { ok: true; name: string; table: FileTable } | { ok: false; error: string };

function pick(candidates: Candidate[], wanted: string): Candidate | null {
  const w = wanted.trim().toLowerCase();
  return (
    candidates.find((c) => c.name === wanted) ??
    candidates.find((c) => c.name.toLowerCase() === w) ??
    candidates.find((c) => c.name.toLowerCase().replace(/\.[^.]+$/, '') === w) ??
    (candidates.length === 1 ? candidates[0] : null)
  );
}

export async function loadSheetFile(
  state: ChatGraphState,
  threadId: string | null,
  wanted: string
): Promise<SheetFileResult> {
  const fromTurn: Candidate[] = (state.turnTabularTexts ?? []).flatMap((t) =>
    t.data ? [{ name: t.name, mimeType: t.mimeType ?? '', data: t.data }] : []
  );
  let candidate = pick(fromTurn, wanted);
  let known = fromTurn.map((c) => c.name);
  if (!candidate && threadId) {
    const fromThread = await getThreadTabularFiles(threadId);
    candidate = pick(fromThread, wanted);
    known = [...new Set([...known, ...fromThread.map((c) => c.name)])];
  }
  if (!candidate) {
    return {
      ok: false,
      error:
        known.length > 0
          ? `Keine Tabellendatei „${wanted}" in diesem Gespräch. Vorhanden: ${known.join(', ')}.`
          : 'In diesem Gespräch ist keine Tabellendatei (Excel, CSV, ODS) angehängt, deren Inhalt ich lesen kann. Bitte die Datei anhängen.',
    };
  }
  try {
    const table = readTableFile(
      Buffer.from(candidate.data, 'base64'),
      candidate.name,
      candidate.mimeType
    );
    if (table.sheets.every((s) => s.rows.length === 0)) {
      return { ok: false, error: `Die Datei „${candidate.name}" enthält keine Zellen.` };
    }
    return { ok: true, name: candidate.name, table };
  } catch (err) {
    log.warn(`[SheetFile] ${candidate.name} nicht lesbar: ${String(err)}`);
    return { ok: false, error: `Die Datei „${candidate.name}" ließ sich nicht als Tabelle lesen.` };
  }
}

/** Was übernommen wurde, in Worten für das Modell — die einzige Grundlage seiner Antwort. */
export function describeFileTable(name: string, table: FileTable): string {
  const parts = table.sheets.map(
    (s) => `„${s.name}" (${s.rows.length} Zeilen × ${s.rows[0]?.length ?? 0} Spalten)`
  );
  const cut = table.truncated
    ? ' Die Datei ist größer als das, was im Chat übernommen wird (höchstens 10 Blätter, 5.000 Zeilen, 100 Spalten); der Rest fehlt — für die ganze Datei gibt es „Datei importieren …" im Workplace.'
    : '';
  return `Aus „${name}" übernommen: ${parts.join(', ')}. Übernommen sind Werte und Formeln, keine Formatierung, keine Diagramme.${cut}`;
}
