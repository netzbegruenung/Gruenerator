/**
 * The retrieve-then-synthesize method, published to MCP clients.
 *
 * No tool on this server writes a finished dossier for the party corpus — the
 * calling model does that itself, because it is the one holding the
 * conversation. What it was missing was our method: which tools in which order,
 * and the citation protocol the app's own notebook answers obey.
 *
 * Everything protocol-shaped is DERIVED from `agents/langgraph/prompts.ts` via
 * the `mcp` surface rather than restated here. A restated copy would drift, and
 * the notebook prompt already lives in enough places.
 */
import {
  buildDraftPromptGeneral,
  buildDraftPromptGrundsatz,
} from '../../agents/langgraph/prompts.js';
import { getMcpExposedCollections } from '../../config/systemCollectionsConfig.js';

/** MCP prompts carry only user/assistant turns — there is no system role. */
export interface PromptMessage {
  role: 'user' | 'assistant';
  content: { type: 'text'; text: string };
}

const CORPUS_WORKFLOW = [
  '## ABLAUF',
  '',
  '1. **Land klären.** DE oder AT — nicht raten. Steht es nicht fest, frage nach.',
  '2. **Ziele wählen.** `gruenerator_search` durchsucht in einem Aufruf mehrere Ziele: `collections` (z. B. `deutschland`, `bundestagsfraktion`, ein Landesverband) und eigene `notebookIds`. Ohne Angabe nur `deutschland`.',
  '3. **Mehrfach suchen, nicht einmal.** 2–4 Varianten des Themas: der wichtigste Begriff allein, dann eine Zusammensetzung, dann ein Synonym. `searchMode:"text"` für Namen, Paragraphen und wörtliche Zitate.',
  '4. **Eingrenzen statt durchwühlen.** `gruenerator_get_filters` (mit `collection` oder `notebookId`) nennt die belegten Werte — Thema (`themes`), Person (`persons`), Typ, Zeitraum (`date_from`/`date_to`) —, `filters` grenzt die Suche damit ein. Filterwerte nie raten. „Was ist neu“: Zeitraum filtern und `sortBy:"date_desc"`.',
  '5. **Nachlesen statt raten.** Jeder Treffer trägt `notebookId` und `sourceId`: `notebook_quellen` mit `action="read"` liest den Zusammenhang (`seite` oder `abschnitt.von` = `charStart`), `action="cite"` mit `zitat` prüft ein wörtliches Zitat.',
  '6. **Quellen gewichten.** Jeder Treffer nennt, soweit bekannt, Art (`contentType`), Herausgeber (`publisher`) und Datum (`date`). Bei „aktuell“ oder „wie stehen sie“ zählt das Neueste, und ein Wahlprogramm oder Beschluss der Partei wiegt mehr als eine Pressemitteilung oder ein Papier der Fraktion. Sag dazu, aus welchem Jahr und von wem eine Aussage stammt.',
  '7. **Erst danach schreiben.** Die Synthese ist deine Aufgabe. `unavailable` im Ergebnis heißt „nicht durchsucht“, nicht „steht nicht drin“.',
].join('\n');

const NOTEBOOK_WORKFLOW = [
  '## ABLAUF',
  '',
  '1. **`notebooks` mit `action="list"`** — die IDs stammen immer von dort, nie aus einer Vermutung. `action="overview"` zeigt ohne KI, was drinsteckt: Umfang, Zeitraum, Gremien, Tags, Priorität, neueste Quellen.',
  '2. **`gruenerator_search` mit `notebookIds`** (oder `notebooks` `action="search"` für eines) — liefert Passagen mit `sourceId`, Seite (`page`) und Zeichenbereich (`charStart`–`charEnd`). Hat das Thema mehrere Aspekte, suche je Aspekt einzeln. `filters` grenzt auf Gremium, Tag, Priorität oder Zeitraum ein (Werte aus `gruenerator_get_filters` mit `notebookId`).',
  '3. **`notebook_quellen` mit `action="read"` und `sourceId`** — den Zusammenhang einer Fundstelle lesen (`seite`, `abschnitt.von` oder eine `section` aus `action="outline"`). Welche Quellen im Notebook liegen, zeigt `action="list"`.',
  '4. **Zitate prüfen: `notebook_quellen` mit `action="cite"` und `zitat`** — bestätigt, dass ein wörtliches Zitat so in der Quelle steht, und liefert seine genaue Fundstelle; mit `claim` statt `zitat` sucht es Sätze, die eine Behauptung belegen könnten.',
  '5. **Mit der Fundstelle belegen.** Nenne je Beleg Titel und Seite bzw. Zeichenbereich aus dem Tool-Ergebnis und nummeriere deine Quellenliste selbst.',
  '',
  'Eine fertige Antwort des Grünerators liefert `notebooks` mit `action="search"` und `answer=true` — eine Zusammenfassung aus zweiter Hand; nur nutzen, wenn die Person genau die will, und dann die `[n]`-Marker samt Quellenliste unverändert weitergeben.',
].join('\n');

/**
 * The corpus protocol. `Grundsatz` (political) is the right base for the party
 * corpus; the notebook variant uses the general one because a user's own
 * collection is not necessarily political.
 */
function corpusProtocol(): string {
  return buildDraftPromptGrundsatz('Grüne Programme und Beschlüsse', 'mcp').system;
}

function notebookProtocol(notebookName: string): string {
  return buildDraftPromptGeneral(notebookName, 'mcp').system;
}

export function buildCorpusMethodText(): string {
  return `${corpusProtocol()}\n\n${CORPUS_WORKFLOW}`;
}

export function buildNotebookMethodText(notebookName: string): string {
  return `${notebookProtocol(notebookName)}\n\n${NOTEBOOK_WORKFLOW}`;
}

/** Wrap a protocol plus the concrete question as an MCP prompt exchange. */
function asPromptMessages(protocol: string, question: string): PromptMessage[] {
  return [
    {
      role: 'user',
      content: {
        type: 'text',
        text: `${protocol}\n\n---\n*Arbeite ab jetzt nach diesem Protokoll.*`,
      },
    },
    {
      role: 'assistant',
      content: {
        type: 'text',
        text: 'Verstanden. Ich recherchiere zuerst über die Tools und schreibe die Antwort anschließend belegt aus den Treffern.',
      },
    },
    { role: 'user', content: { type: 'text', text: question } },
  ];
}

export function buildRecherchePrompt(frage: string, land: 'DE' | 'AT'): PromptMessage[] {
  const landHint =
    land === 'AT'
      ? 'Land: Österreich (AT). Nutze die österreichischen Sammlungen (`oesterreich`, `gruene-at`).'
      : 'Land: Deutschland (DE). Nutze die deutschen Sammlungen (`deutschland`, `bundestagsfraktion`, `gruene-de`).';
  return asPromptMessages(`${buildCorpusMethodText()}\n\n${landHint}`, frage);
}

export function buildNotebookPrompt(frage: string, notebook?: string): PromptMessage[] {
  const name = notebook?.trim() || 'das gewählte Notebook';
  const hint = notebook?.trim()
    ? `Gefragt ist das Notebook „${notebook.trim()}". Finde seine ID über \`notebooks\` mit \`action="list"\`.`
    : 'Frage die Person, welches Notebook gemeint ist, falls `notebooks` mit `action="list"` mehrere zurückgibt.';
  return asPromptMessages(`${buildNotebookMethodText(name)}\n\n${hint}`, frage);
}

/**
 * The collection catalog as a readable resource. Derived from the canonical
 * config, so a new collection shows up here without a second edit.
 */
export function buildCollectionCatalog(): string {
  const collections = getMcpExposedCollections();
  const rows = collections.map((c) => {
    const filters = (c.filterableFields ?? []).map((f) => f.field);
    const filterCell = filters.length > 0 ? filters.join(', ') : '—';
    return `| \`${c.key}\` | ${c.country ?? '—'} | ${c.name} | ${c.description} | ${filterCell} |`;
  });
  return [
    '# Sammlungen des Grünerator-MCP',
    '',
    `${collections.length} Sammlungen sind über \`gruenerator_search\` erreichbar.`,
    'Ohne `collection`-Parameter wird nur die Standardsammlung durchsucht — Landesverbände,',
    'KommunalWiki und Böll-Stiftung musst du explizit anfragen.',
    '',
    '| Schlüssel | Land | Name | Inhalt | Filterfelder |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
    'Filterwerte niemals raten — `gruenerator_get_filters` nennt die tatsächlich belegten Werte',
    'samt Trefferzahl. Landesverbände teilen sich intern eine Qdrant-Sammlung und bekommen',
    'ihren Filter automatisch; du musst ihn nicht setzen.',
  ].join('\n');
}

/** The full method document, for clients that read resources rather than prompts. */
export function buildMethodDocument(): string {
  return [
    '# Methode: mehrere Quellen abrufen, dann belegt zusammenfassen',
    '',
    'Dieser Server liefert Belege, keine fertigen Texte. Die Synthese ist deine Aufgabe,',
    'nach dem folgenden Protokoll. Einzige Ausnahme auf ausdrücklichen Wunsch:',
    '`notebooks` mit `action="search"` und `answer=true`.',
    '',
    '---',
    '',
    '## A) Programme und Beschlüsse der Grünen',
    '',
    buildCorpusMethodText(),
    '',
    '---',
    '',
    '## B) Eigener Quellenbestand (Notebooks)',
    '',
    buildNotebookMethodText('das gewählte Notebook'),
    '',
    '---',
    '',
    'Die Sammlungsliste steht unter `gruenerator://sammlungen`.',
  ].join('\n');
}
