import { BoardImportError, type ImportedBoard } from './buildBoard';
import { looksLikeDeckExport, parseNextcloudDeckExport } from './importDeck';
import { looksLikeTrelloExport, parseTrelloExport } from './importTrello';
import { looksLikeWekanExport, parseWekanExport } from './importWekan';

/** JSON wird am Aufbau erkannt; Wekan zuerst, weil es sich über `_format` eindeutig ausweist. */
const JSON_PARSERS = [
  { looksLike: looksLikeWekanExport, parse: parseWekanExport },
  { looksLike: looksLikeDeckExport, parse: parseNextcloudDeckExport },
  { looksLike: looksLikeTrelloExport, parse: parseTrelloExport },
];

/** Text einer `.json`-Datei → Boards aus Trello, Nextcloud Deck oder Wekan. */
export function parseBoardJson(text: string, createdBy: string): ImportedBoard[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BoardImportError('Die Datei ist kein gültiges JSON.');
  }
  const parser = JSON_PARSERS.find((p) => p.looksLike(raw));
  if (!parser) {
    throw new BoardImportError(
      'Das JSON stammt nicht aus Trello, Nextcloud Deck oder Wekan. Andere Werkzeuge bitte als CSV exportieren.'
    );
  }
  return parser.parse(raw, createdBy);
}
