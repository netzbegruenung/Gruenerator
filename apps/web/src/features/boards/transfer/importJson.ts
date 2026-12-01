import { BoardImportError, type ImportedBoard } from './buildBoard';
import { looksLikeDeckExport, parseNextcloudDeckExport } from './importDeck';
import { readTable, type ImportTable } from './importTable';
import { looksLikeTrelloExport, parseTrelloExport } from './importTrello';
import { looksLikeWekanExport, parseWekanExport } from './importWekan';

/**
 * Eine Tür für alle Board-Importe: JSON wird am Aufbau erkannt (Deck, Trello,
 * Wekan), alles andere als Tabelle gelesen — deren Spaltenzuordnung bestätigt
 * die Person im Dialog, bevor ein Board entsteht.
 */
export type ImportFileResult =
  | { kind: 'boards'; boards: ImportedBoard[] }
  | { kind: 'table'; table: ImportTable; title: string };

const JSON_PARSERS = [
  { looksLike: looksLikeWekanExport, parse: parseWekanExport },
  { looksLike: looksLikeDeckExport, parse: parseNextcloudDeckExport },
  { looksLike: looksLikeTrelloExport, parse: parseTrelloExport },
];

export async function readImportFile(file: File, createdBy: string): Promise<ImportFileResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.json$/i.test(file.name)) {
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new BoardImportError('Die Datei ist kein gültiges JSON.');
    }
    const parser = JSON_PARSERS.find((p) => p.looksLike(raw));
    if (!parser) {
      throw new BoardImportError(
        'Das JSON stammt nicht aus Trello, Nextcloud Deck oder Wekan. Andere Werkzeuge bitte als CSV exportieren.'
      );
    }
    return { kind: 'boards', boards: parser.parse(raw, createdBy) };
  }
  return {
    kind: 'table',
    table: await readTable(bytes),
    title: file.name.replace(/\.[^.]+$/, '').trim() || 'Importiertes Board',
  };
}
