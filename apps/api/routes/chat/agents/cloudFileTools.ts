/**
 * `cloud_files` — die Dateiablagen der Person im agentischen Loop.
 *
 * EIN Werkzeug mit `action`-Enum, wie die Werkzeuge in `personalDataTools.ts`
 * und aus demselben Grund: der Werkzeugkatalog ist der größte Token-Posten
 * jedes Aufrufs, sechs Einzelwerkzeuge wären der teuerste mögliche Zuschnitt.
 *
 * Lesen ist der Normalfall. Schreiben gibt es nur in einer EIGENEN
 * Wolke-Verbindung, an der die Person „Lesen und
 * ablegen" eingeschaltet hat (`CloudRoot.writable`); es läuft über
 * `NextcloudShareWriter`, der das selbst noch einmal prüft. Neues anlegen
 * (`create_folder`, `save`, `save_artifact`) geschieht direkt; Umbenennen,
 * Verschieben und Aufräumen (`rename`, `move`, `reorganize`) zeigen erst eine
 * Karte mit allen Schritten (`wolke_reorganize`), über MCP der
 * `confirm=true`-Zweischritt. Löschen und Überschreiben gibt es nicht.
 * `add_connection` ändert das eigene KONTO und läuft ebenfalls über eine Karte.
 *
 * Der Provider kommt über `ctx` herein, nicht über einen Import: so läuft der
 * Test ohne Netz und ohne Datenbank.
 */
import { type WolkeFolderRef } from '@gruenerator/contracts';
import { isAllowed } from '@gruenerator/shared/products';
import { looksLikeCloudSharePath } from '@gruenerator/shared/utils';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { lastUserText } from '../../../agents/langgraph/ChatGraph/nodes/classifierHeuristics.js';
import { CURRENT_PRODUCT } from '../../../config/product.js';
import { NotebookQdrantHelper } from '../../../database/services/NotebookQdrantHelper.js';
import {
  classifyWebdavStatus,
  davMessageOf,
  statusOf,
} from '../../../services/api-clients/nextcloudApiClient.js';
import { extractTextFromFile } from '../../../services/document-services/DocumentProcessingService/textExtraction.js';
import {
  ArtifactFileError,
  SAVABLE_ARTIFACT_KINDS,
  artifactToFiles,
  type ArtifactFile,
  type SavableArtifactKind,
} from '../../../services/files/artifactToFile.js';
import {
  CONTENT_SEARCH_MAX_BYTES,
  CONTENT_SEARCH_MAX_FILES,
  searchCloudContents,
  type ContentSearchResult,
} from '../../../services/files/cloudContentSearch.js';
import {
  CLOUD_REORGANIZE_MAX_OPS,
  CloudAccessError,
  describeOp,
  describeWriteError,
  getCloudProvider,
  listAllCloudRoots,
  nextcloudShareProvider,
  nextcloudShareWriter,
  summarizeReorganize,
} from '../../../services/files/index.js';
import { NoTextExtractedError } from '../../../services/OcrService/errors.js';
import { createLogger } from '../../../utils/logger.js';
import { productText } from '../../../utils/productText.js';
import { maybeRunHeadlessDirectWrite } from '../services/agenticLoop/headlessDirectWrite.js';
import { awaitingConfirmation } from '../services/awaitingConfirmation.js';
import { attachedCloudShareLinks, findCloudShareUrls } from '../services/cloudConnectionContext.js';
import { emitToolConfirmAction, newActionId } from '../services/confirmActionService.js';

import { confirmGate } from './confirmGate.js';

import type {
  ChatGraphState,
  PendingAction,
  SearchResult,
} from '../../../agents/langgraph/ChatGraph/types.js';
import type {
  CloudConnectionErrorCode,
  CloudEntry,
  CloudFileProvider,
  CloudListing,
  CloudProviderId,
  CloudRoot,
  NextcloudShareWriter,
  CloudWriteOp,
} from '../../../services/files/index.js';
import type { SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';
import type { SSEWriter } from '../services/sseHelpers.js';

const log = createLogger('cloudFileTools');

/** Wie viele Einträge höchstens in die Modellantwort wandern. */
const MAX_ENTRIES_IN_ANSWER = 40;

/** Wie viel Text ein `read` höchstens erdet, bevor es in Stücke zerfällt. */
const READ_CHUNK_CHARS = 4000;
const READ_MAX_CHUNKS = 6;

/**
 * Wie viel eine registrierte Auflistung im Quellenblock behalten darf.
 *
 * Der Standard der Registry sind 1500 Zeichen (`SNIPPET_CHARS`); 40 Einträge
 * mit Pfad und Größe liegen darüber und wuerden still abgeschnitten - genau
 * die Ausfallform, gegen die `renderListing` unten seine `note` schreibt.
 */
const LISTING_SNIPPET_CHARS = 4000;

/** Ein an ein Notebook gehängter Wolke-Ordner, mit dem Notebook dazu. */
export interface AttachedNotebookFolder {
  shareLinkId: string;
  folderPath: string;
  folderName: string;
  notebook: string;
  includeSubfolders: boolean;
}

let notebookHelperSingleton: NotebookQdrantHelper | null = null;
function notebookHelper(): NotebookQdrantHelper {
  notebookHelperSingleton ??= new NotebookQdrantHelper();
  return notebookHelperSingleton;
}

/**
 * Die an Notebooks gehängten Wolke-Ordner der Person.
 *
 * Sie liegen NICHT bei der Verbindung, sondern je Notebook in
 * `settings.wolke_folders` im Qdrant-Payload - eine Verbindung weiss also von
 * sich aus nicht, wofür sie benutzt wird. Hier wird das umgedreht, damit
 * `list_connections` die eigentliche Frage dahinter („verbunden wofür?") mit
 * EINEM Aufruf mitbeantwortet.
 */
async function listAttachedNotebookFolders(userId: string): Promise<AttachedNotebookFolder[]> {
  const collections = await notebookHelper().getUserNotebookCollectionsLight(userId);
  return collections.flatMap((collection) => {
    const raw = collection.settings?.wolke_folders;
    if (!Array.isArray(raw)) return [];
    return (raw as WolkeFolderRef[])
      .filter((f) => f && typeof f.shareLinkId === 'string' && typeof f.folderPath === 'string')
      .map((f) => ({
        shareLinkId: f.shareLinkId,
        folderPath: f.folderPath,
        folderName: f.folderName || f.folderPath.split('/').filter(Boolean).pop() || '/',
        notebook: collection.name,
        includeSubfolders: f.includeSubfolders === true,
      }));
  });
}

export interface CloudToolCtx {
  state: ChatGraphState;
  sse: SSEWriter;
  threadId: string | null;
  sourceRegistry: SourceRegistry;
  /** Ein Anbieter für ALLE Wurzeln. Injiziert, damit der Test ihn fälscht. */
  provider?: CloudFileProvider;
  /** Anbieter je `providerId` — der Test fälscht damit mehrere. */
  providers?: Partial<Record<CloudProviderId, CloudFileProvider>>;
  /** Alle Wurzeln der Person. Injiziert aus demselben Grund. */
  listRoots?: (userId: string) => Promise<CloudRoot[]>;
  /** Die an Notebooks gehängten Ordner. Injiziert, damit der Test ohne Qdrant
   *  läuft. */
  listNotebookFolders?: (userId: string) => Promise<AttachedNotebookFolder[]>;
  /** Schreibzugriff. Injiziert, damit der Test ohne Netz läuft. */
  writer?: Pick<NextcloudShareWriter, 'createFolder' | 'saveFile' | 'reorganize'>;
  /** Artefakt → Datei(en). Injiziert, damit der Test ohne Renderer läuft. */
  artifactFiles?: typeof artifactToFiles;
}

/** Aktionen, die in die Ablage schreiben. */
const WRITE_ACTIONS = new Set([
  'create_folder',
  'save',
  'save_artifact',
  'rename',
  'move',
  'reorganize',
]);

/** Wie tief `tree` geht: so tief wie jedes Blättern (`CLOUD_BROWSE_MAX_DEPTH`). */
const CLOUD_TREE_MAX_DEPTH = 8;
/** Wie viele Ordner bzw. Dateinamen je Ordner `tree` zeigt. */
const TREE_MAX_FOLDERS = 150;
const TREE_FILES_PER_FOLDER = 8;

/** OneDrive and Google Drive come through the account connections. */
const HAS_DRIVES = isAllowed(CURRENT_PRODUCT.apiPrefixes, '/api/connections');
/** Sharepics and the recipe for tidy folders are Grünerator content. */
const HAS_SHAREPICS = CURRENT_PRODUCT.partyMembership;

const NO_WRITABLE_CONNECTION = productText(
  'Keine Verbindung erlaubt das Schreiben. Die Person schaltet es an einer eigenen Wolke-Verbindung unter Einstellungen → Wolke mit „Lesen und ablegen" ein; dafür muss der Ordner in Nextcloud mit „Bearbeiten erlauben" geteilt sein — sag ihr das.'
);

const NO_SESSION = 'Keine Nutzer-Sitzung — diese Aktion braucht eine angemeldete Person.';
const NO_CONNECTION = productText`Für dieses Konto ist keine Wolke verbunden${HAS_DRIVES ? ' (und auch kein OneDrive oder Google Drive)' : ''}. Eine Wolke-Verbindung entsteht über einen öffentlichen Freigabe-Link aus der Wolke — entweder unter Einstellungen → Wolke, oder hier im Chat mit action="add_connection".${HAS_DRIVES ? ' OneDrive (Microsoft 365) und Google Drive verbindet die Person in den Einstellungen unter Konnektoren.' : ''}`;

/**
 * Die eine errorCode→Prosa-Stelle im Backend, ans MODELL gerichtet: sie muss
 * die nächste sinnvolle Aktion nennen, nicht nur den Befund. Die
 * personengerichtete Schwester lebt in
 * `packages/wolke/src/lib/connectionErrors.ts` — zwei Maps, weil die API kein
 * Frontend-Paket importiert und die Adressaten verschieden sind.
 *
 * Zur 401-Deutung: `public.php/webdav` prüft die Auth VOR der Pfadauflösung,
 * ein 401 heißt also immer „Token abgewiesen" — `password_required`, wenn das
 * Token stimmt und das Passwort fehlt oder falsch ist, sonst `invalid_link`
 * (gelöscht, abgelaufen).
 */
const CLOUD_ERROR_REASONS: Record<CloudConnectionErrorCode, string> = {
  invalid_link: productText(
    'Der Freigabe-Link ist nicht (mehr) nutzbar: Entweder hat er nicht die Form https://<wolke>/s/<token>, oder die Freigabe wurde gelöscht oder ist abgelaufen. Die Person kann in der Wolke einen neuen Link erstellen und ihn unter Einstellungen → Wolke (oder hier per add_connection) neu verbinden — sag ihr das.'
  ),
  password_required: productText(
    'Die Freigabe ist passwortgeschützt, und das Passwort fehlt oder stimmt nicht mehr. Die Person trägt es unter Einstellungen → Wolke an der Verbindung ein — sag ihr das, und frag NICHT im Chat nach dem Passwort.'
  ),
  forbidden: 'Die Freigabe ist nicht mehr aktiv.',
  not_found: 'Unter diesem Link liegt nichts (mehr).',
  file_drop:
    'Das ist eine Upload-Freigabe („Dateien ablegen") — aus ihr kann nichts gelesen werden. Die Person braucht einen Freigabe-Link mit der Berechtigung „Nur anzeigen" — sag ihr das.',
  no_write_permission: productText(
    'Die Freigabe erlaubt kein Bearbeiten. Die Person teilt den Ordner in Nextcloud mit „Bearbeiten erlauben", verbindet den neuen Link und schaltet unter Einstellungen → Wolke das Ablegen ein — sag ihr das.'
  ),
  file_share: productText(
    'Der Link gibt eine einzelne Datei frei, keinen Ordner — als Wolke-Verbindung taugt er nicht. Die Person sollte in der Wolke den übergeordneten Ordner teilen und diesen Link verbinden; soll nur diese eine Datei in ein Notebook, kann sie den Link im Notebook unter „Wolke" einfügen — sag ihr das.'
  ),
  unknown: 'Der Link ließ sich nicht öffnen.',
};

function requireUserId(state: ChatGraphState): string | null {
  return state.agentConfig?.userId ?? null;
}

/** Wie der Anbieter in Titeln und Meldungen heißt. */
const SERVICE_NAME: Record<CloudProviderId, string> = {
  'nextcloud-share': productText('Wolke'),
  onedrive: 'OneDrive',
  'google-drive': 'Google Drive',
};

/**
 * Nextcloud-Wolke: `CLOUD_ERROR_REASONS` benennt Freigabe-Links. Für die
 * Drive-Anbieter gibt es keinen Link, nur das verbundene Konto.
 */
function reasonFor(root: CloudRoot, code: CloudConnectionErrorCode): string {
  if (root.providerId === 'nextcloud-share') return CLOUD_ERROR_REASONS[code];
  return code === 'forbidden'
    ? 'Der Zugriff wurde abgelehnt oder ist abgelaufen. Die Person muss die Verbindung in den Einstellungen unter Konnektoren neu verbinden — sag ihr das.'
    : 'Der Zugriff ließ sich gerade nicht prüfen.';
}

/** Anzeigename einer Wurzel — nie der Link, der ist das Zugangsmittel. */
function rootLabel(root: CloudRoot): string {
  const base = root.label || root.host || productText('Wolke');
  return root.origin === 'group' && root.sharedVia
    ? `${base} (geteilt über ${root.sharedVia.groupName})`
    : base;
}

function formatSize(bytes: number | null): string {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function entryLine(entry: CloudEntry): string {
  const parts = [entry.isDirectory ? 'Ordner' : formatSize(entry.size)].filter(Boolean);
  if (!entry.isDirectory && !entry.isSupported) parts.push('nicht auslesbar');
  return parts.join(' · ');
}

/**
 * Eine Auflistung so zurückgeben, dass eine Kürzung SICHTBAR ist. Eine stumm
 * abgeschnittene Liste ist die teuerste Ausfallform — sie sieht aus wie eine
 * vollständige Antwort.
 */
function renderListing(
  root: CloudRoot,
  path: string,
  listing: {
    entries: CloudEntry[];
    folderCount: number;
    depthLimited: boolean;
    truncated: boolean;
    note?: string;
  }
): Record<string, unknown> {
  const shown = listing.entries.slice(0, MAX_ENTRIES_IN_ANSWER);
  const notes: string[] = [];
  if (listing.entries.length > shown.length) {
    notes.push(
      `Nur die ersten ${shown.length} von ${listing.entries.length} Einträgen sind hier aufgeführt.`
    );
  }
  if (listing.truncated) {
    notes.push(
      'Der Ordner enthält mehr Dateien, als ein Durchlauf erfasst — die Liste ist unvollständig.'
    );
  }
  if (listing.depthLimited) {
    notes.push('Tiefer liegende Unterordner wurden nicht mehr geöffnet.');
  }
  if (listing.note) notes.push(listing.note);
  return {
    connectionId: root.connectionId,
    connection: rootLabel(root),
    path: path || '/',
    entryCount: listing.entries.length,
    folderCount: listing.folderCount,
    entries: shown.map((e) => ({
      path: e.path,
      name: e.name,
      isDirectory: e.isDirectory,
      readable: e.isSupported,
      info: entryLine(e),
    })),
    ...(notes.length ? { note: notes.join(' ') } : {}),
  };
}

/**
 * Inhaltssuche → Antwort. Jede Fundstelle wird eine zitierbare Quelle; was
 * nicht durchsucht wurde, steht vollständig in `note`, damit „nichts
 * gefunden" nie als „nichts da" ankommt.
 */
function renderContentSearch(
  root: CloudRoot,
  path: string,
  result: ContentSearchResult,
  reg: SourceRegistry
): Record<string, unknown> {
  const where = `${SERVICE_NAME[root.providerId]}-Suche „${result.terms.join(' ')}" in ${rootLabel(root)}${path ? ` / ${path}` : ''}`;
  const notes: string[] = [];
  const { skipped } = result;
  if (skipped.overLimit > 0) {
    notes.push(
      `${skipped.overLimit} weitere lesbare Dateien wurden nicht durchsucht (Deckel: ${CONTENT_SEARCH_MAX_FILES} Dateien bzw. ${Math.round(CONTENT_SEARCH_MAX_BYTES / 1024 / 1024)} MB je Suche, die neuesten zuerst). Mit path auf einen Unterordner eingrenzen; wer in diesem Ordner regelmäßig sucht, legt aus ihm ein Notebook an.`
    );
  }
  if (skipped.needsOcr.length > 0) {
    notes.push(
      `${skipped.needsOcr.length} Scans oder Bilder ohne Textschicht wurden nicht durchsucht (dafür bräuchte es Texterkennung — einzeln mit read lesen oder den Ordner als Notebook anlegen).`
    );
  }
  if (skipped.unreadable.length > 0) {
    notes.push(`${skipped.unreadable.length} Dateien ließen sich nicht lesen.`);
  }
  if (result.listingIncomplete) {
    notes.push(
      'Der Ordner ist größer als ein Durchlauf erfasst — nicht alle Unterordner wurden geöffnet.'
    );
  }

  if (result.hits.length === 0) {
    groundNote(
      reg,
      where,
      [`Kein Treffer in ${result.searched} durchsuchten Dateien.`, ...notes].join(' ')
    );
  }
  const sources = result.hits.length
    ? reg.register(
        result.hits.map((hit, idx): SearchResult => ({
          source: `wolke:${root.connectionId}:${hit.path}`,
          title: hit.name,
          content: hit.snippets.length
            ? [`Fundstellen in ${hit.path}:`, ...hit.snippets].join('\n\n')
            : `Dateiname passt: ${hit.path}`,
          relevance: 0.7,
          chunkIndex: idx,
        }))
      )
    : null;

  return {
    connectionId: root.connectionId,
    connection: rootLabel(root),
    path: path || '/',
    terms: result.terms,
    searchedFiles: result.searched,
    hitCount: result.hits.length,
    hits: result.hits.map((hit) => ({
      path: hit.path,
      occurrences: hit.occurrences,
      ...(hit.nameMatch ? { nameMatch: true } : {}),
    })),
    ...(sources ? { sources } : {}),
    ...(notes.length ? { note: notes.join(' ') } : {}),
  };
}

/** Wurzel per Id auflösen, mit einer Fehlermeldung, die das Modell weiterbringt. */
function pickRoot(
  roots: CloudRoot[],
  connectionId: string | undefined,
  forWriting = false
): { root: CloudRoot } | { error: string } {
  const active = roots.filter((r) => r.isActive);
  if (active.length === 0) return { error: NO_CONNECTION };
  // Fürs Schreiben zählt nur, was schreiben darf — sonst müsste das Modell bei
  // einer beschreibbaren und drei lesenden Verbindungen raten.
  const usable = forWriting && !connectionId ? active.filter((r) => r.writable === true) : active;
  if (usable.length === 0) return { error: NO_WRITABLE_CONNECTION };
  if (!connectionId) {
    if (usable.length === 1) return { root: usable[0] };
    return {
      error: `Es gibt mehrere Verbindungen — gib connectionId an. Verfügbar: ${usable
        .map((r) => `${r.connectionId} (${rootLabel(r)})`)
        .join(', ')}`,
    };
  }
  const match = usable.find((r) => r.connectionId === connectionId);
  if (!match) {
    return {
      error: `Keine aktive Verbindung mit der Id "${connectionId}". Rufe zuerst action="list_connections" auf.`,
    };
  }
  return { root: match };
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Eine Auflistung als QUELLE eintragen — nicht als Vorgangsnotiz.
 *
 * Der Schreiber im split-Modus sieht keine Werkzeugergebnisse, sondern nur den
 * gerenderten Quellenblock. `note()` landet dort unter „VORGÄNGE IN DIESEM TURN
 * (… KEINE Quellen)" und ist damit ausdrücklich kein Antwortmaterial. Live am
 * 01.09.2026 hatte `list_connections` die eine Verbindung geholt, und die
 * Antwort lautete trotzdem „mir liegen keine Informationen darüber vor" —
 * derselbe Ausfall, den `ground()` in `personalDataTools.ts` beschreibt, und
 * dieselbe Trennung ist die Reparatur: Listen registrieren, Vorgänge notieren.
 *
 * EINE Quelle je Auflistung, nicht eine je Eintrag: `checkSearchBudget` deckelt
 * bei MAX_SOURCES (20) gegen `freshSize`, ein Ordner mit 40 Dateien würde dem
 * Loop also vortäuschen, er habe genug recherchiert.
 */
function groundText(reg: SourceRegistry, title: string, content: string): void {
  if (!content.trim()) return;
  reg.register([{ source: 'wolke', title, content }], {
    snippetChars: LISTING_SNIPPET_CHARS,
  });
}

/**
 * Eine Vorgangszeile — geprüft, verbunden, nichts gefunden.
 *
 * Bleibt bei `note()`: das ist kein abgerufenes Material. Als Quelle eingetragen
 * würde es als Recherche DIESES Turns persistiert und könnte später den Inhalt
 * eines Dokuments stellen — der Grund, den `sourceRegistry.note` nennt.
 */
function groundNote(reg: SourceRegistry, title: string, content: string): void {
  reg.note(title, content);
}

/**
 * Das Ergebnis von `renderListing` erden — als Quelle, wenn etwas drinsteht,
 * sonst als Fehlanzeige. Der Schreiber bekommt hier dieselben Einträge wie die
 * Karte, samt Pfad: ohne ihn kann er den Ordner benennen, aber nichts daraus
 * zitieren und keinen Folgeaufruf vorbereiten.
 */
function groundListing(
  reg: SourceRegistry,
  title: string,
  rendered: Record<string, unknown>,
  emptyNote: string
): void {
  const entries = (rendered.entries ?? []) as Array<{
    path: string;
    name: string;
    isDirectory: boolean;
    info: string;
  }>;
  if (entries.length === 0) {
    groundNote(reg, title, emptyNote);
    return;
  }
  const lines = entries.map(
    (e) => `${e.name}${e.isDirectory ? '/' : ''} — ${e.path}${e.info ? ` (${e.info})` : ''}`
  );
  const note = typeof rendered.note === 'string' ? rendered.note : '';
  groundText(reg, title, [lines.join('\n'), note].filter(Boolean).join('\n\n'));
}

function chunkText(text: string): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length && chunks.length < READ_MAX_CHUNKS; i += READ_CHUNK_CHARS) {
    chunks.push(text.slice(i, i + READ_CHUNK_CHARS));
  }
  return chunks;
}

export function makeCloudFilesTool(ctx: CloudToolCtx): Tool {
  const { state, sse, threadId, sourceRegistry } = ctx;
  const providerFor = (id: CloudProviderId): CloudFileProvider =>
    ctx.provider ?? ctx.providers?.[id] ?? getCloudProvider(id);
  // Verbinden und Link-Prüfung gibt es nur für die Wolke (Freigabe-Links).
  const provider = ctx.provider ?? ctx.providers?.['nextcloud-share'] ?? nextcloudShareProvider;
  const rootsOf = ctx.listRoots ?? listAllCloudRoots;
  const foldersOf = ctx.listNotebookFolders ?? listAttachedNotebookFolders;

  // Über `@link` angehängte Freigabe-Links stehen nicht im Nachrichtentext —
  // ohne diese Zeile weiß das Modell nichts von ihnen und könnte
  // `add_connection` gar nicht mit ihnen aufrufen. GETIPPTE Links stehen zwar
  // im Text, aber ohne diesen Hinweis nahm das Modell live den URL-Pfad
  // (`s/<token>`) als Dateipfad für `read` — der sanktionierte Weg muss im
  // Werkzeug selbst stehen.
  const attachedLinks = [
    ...new Set([
      ...attachedCloudShareLinks(state.attachedWebpageUrls),
      ...findCloudShareUrls(state.lastUserTextNoMentions ?? lastUserText(state)),
    ]),
  ];
  const attachedNote =
    attachedLinks.length > 0
      ? `\n\nIn dieser Nachricht ist ein Freigabe-Link ANGEHÄNGT oder GENANNT: ${attachedLinks.join(', ')}. Für einen solchen Link sind add_connection und test_connection die richtigen Aktionen (dabei darf 'link' entfallen — der angehängte bzw. genannte wird genommen); als 'path' für list/read taugt er nie.`
      : '';

  return tool({
    description: productText`Zugriff auf die verbundenen Dateiablagen der Person — die ${productText('Wolke').toUpperCase()} (Nextcloud-Freigaben)${HAS_DRIVES ? ', OneDrive (Microsoft 365) und Google Drive' : ''}: Ordner durchsehen, Dateien finden und lesen.

NUTZE FÜR: welche Ablagen (Wolke-Links${HAS_DRIVES ? ', OneDrive, Google Drive' : ''}) die Person verbunden hat und an welchen Notebooks sie hängen (list_connections — beantwortet „welche Ordner sind verbunden?" vollständig, ein zweiter Aufruf ist dafür nicht nötig), was in einem Ordner liegt (list), die Ordnerstruktur auf einen Blick (tree — nur Ordner mit Dateianzahl), eine Datei über ihren Namen finden (find, optional ab einem Unterordner mit path), Stichwörter IM INHALT der Dateien suchen (search mit query, optional path und extensions — liest bis zu ${CONTENT_SEARCH_MAX_FILES} Dateien ohne Texterkennung und liefert Fundstellen; Scans findet sie nicht), den Inhalt einer Datei lesen und zitieren (read), eine Verbindung prüfen (test_connection), einen Freigabe-Link hinzufügen (add_connection — wird der Person zur Bestätigung angezeigt).

SCHREIBEN geht nur in einer Wolke-Verbindung mit writable=true (siehe list_connections): Ordner anlegen, auch verschachtelt (create_folder mit path), Text als Datei ablegen (save mit path = Zielordner, name, content), ein Grünerator-Dokument${HAS_SHAREPICS ? ' oder Sharepic' : ''} ablegen (save_artifact mit artifactKind + artifactId, Dokument → .docx${HAS_SHAREPICS ? ', Sharepic → PNG' : ''}) — das läuft direkt. Umbenennen (rename mit path + newName), Verschieben (move mit path + targetPath) und Aufräumen (reorganize mit operations, höchstens ${CLOUD_REORGANIZE_MAX_OPS} Schritte) zeigen der Person erst eine Bestätigungskarte. Mehrere Änderungen an einer Struktur sind EIN reorganize, nie viele Einzelaufrufe; vorher mit tree ansehen. Belegte Namen werden nie überschrieben (Datei bekommt „ (2)"), gelöscht wird nichts.${HAS_SHAREPICS ? ' Wie man eine Ablage sinnvoll ordnet, beschreibt das Rezept @wolke-ablage.' : ''}

NICHT für: Dateien, die in DIESER Nachricht angehängt sind (dafür 'dokumente_lesen'), eigene Grünerator-Dokumente und Tabellen (dafür 'documents'), Notebooks (dafür 'notebooks') oder das Web (dafür 'web_search').

Pfade sind immer relativ zur Verbindung; nimm sie aus einer vorherigen Antwort, rate sie nie. add_connection gilt nur für Wolke-Freigabe-Links.${HAS_DRIVES ? ' GOOGLE DRIVE ist flach und zeigt NUR Dateien, die die Person im Google-Dateiwähler ausgewählt hat — eine leere oder dünne Liste heißt „nicht ausgewählt", nie „leeres Drive"; die Antwort trägt dazu einen Hinweis, den du weitergibst. OneDrive hat echte Ordner und Pfade.' : ''}${attachedNote}`,
    inputSchema: z.object({
      action: z.enum([
        'list_connections',
        'list',
        'find',
        'search',
        'read',
        'test_connection',
        'add_connection',
        'tree',
        'create_folder',
        'save',
        'save_artifact',
        'rename',
        'move',
        'reorganize',
      ]),
      connectionId: z
        .string()
        .optional()
        .describe('Id aus list_connections; bei genau einer Verbindung weglassbar'),
      path: z
        .string()
        .optional()
        .describe('Ordner- bzw. Dateipfad relativ zur Verbindung (list/read)'),
      recursive: z
        .boolean()
        .default(false)
        .describe('Bei list: auch Unterordner durchlaufen (langsamer)'),
      name: z.string().optional().describe('Namensbestandteil der gesuchten Datei (find)'),
      query: z
        .string()
        .optional()
        .describe(
          'Stichwörter für die Inhaltssuche (search); alle müssen vorkommen, "Phrasen" in Anführungszeichen'
        ),
      extensions: z
        .array(z.string())
        .optional()
        .describe('Endungen als Filter, z. B. ["pdf"] (find)'),
      link: z
        .string()
        .optional()
        .describe('Öffentlicher Freigabe-Link (add_connection, test_connection)'),
      label: z.string().optional().describe('Anzeigename der neuen Verbindung (add_connection)'),
      content: z.string().optional().describe('Dateiinhalt als Text (save)'),
      newName: z.string().optional().describe('Neuer Name ohne Pfad (rename)'),
      targetPath: z
        .string()
        .optional()
        .describe('Neuer vollständiger Pfad samt Namen relativ zur Verbindung (move)'),
      artifactKind: z
        .enum(SAVABLE_ARTIFACT_KINDS)
        .optional()
        .describe(
          productText(
            'Art des Grünerator-Inhalts (save_artifact): doc, canvas (Sharepic/Design), pdf, file'
          )
        ),
      artifactId: z
        .string()
        .optional()
        .describe(productText('Id des Grünerator-Inhalts (save_artifact)')),
      operations: z
        .array(
          z.discriminatedUnion('op', [
            z.object({ op: z.literal('create_folder'), path: z.string() }),
            z.object({ op: z.literal('move'), from: z.string(), to: z.string() }),
            z.object({ op: z.literal('rename'), path: z.string(), newName: z.string() }),
          ])
        )
        .max(CLOUD_REORGANIZE_MAX_OPS)
        .optional()
        .describe(
          'Schritte in Ausführungsreihenfolge (reorganize): erst Ordner anlegen, dann verschieben'
        ),
    }),
    execute: async (args) => {
      const { action, connectionId, path, recursive, name, extensions, link, label, query } = args;
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };

      // Ein angehängter Link ist der Rückfall, nicht der Vorrang: nennt das
      // Modell einen, gilt der genannte — und ein `connectionId` meint eine
      // GESPEICHERTE Verbindung, da darf der Anhang nicht dazwischenfahren.
      const resolvedLink =
        link?.trim() ||
        (action === 'add_connection' || !connectionId ? attachedLinks[0] : undefined) ||
        undefined;

      if (action === 'add_connection') {
        return addConnection({
          userId,
          link: resolvedLink,
          label,
          provider,
          sse,
          threadId,
          sourceRegistry,
          state,
        });
      }

      if (action === 'test_connection' && resolvedLink) {
        // Ein noch nicht gespeicherter Link — genau der Fall, den die
        // Einrichtung in den Einstellungen abdeckt.
        const result = await provider.test({ link: resolvedLink });
        const note = result.ok
          ? `Der Link funktioniert${result.entryCount != null ? ` und enthält ${result.entryCount} Einträge` : ''}.`
          : `Der Link ist nicht nutzbar. ${CLOUD_ERROR_REASONS[result.errorCode ?? 'unknown']}`;
        groundNote(sourceRegistry, productText('Wolke-Link geprüft'), note);
        return { ...result, note };
      }

      let roots: CloudRoot[];
      try {
        roots = await rootsOf(userId);
      } catch (err) {
        log.warn('listRoots failed', err);
        const message = `Verbindungen konnten nicht geladen werden: ${errMessage(err)}`;
        groundNote(sourceRegistry, productText('Wolke'), message);
        return { error: message };
      }

      if (action === 'list_connections') {
        const active = roots.filter((r) => r.isActive);
        if (active.length === 0) {
          // Kein leeres Ergebnis zurückgeben: eine erfundene Fehlanzeige („du
          // hast keine Dateien") ist teurer als ein klarer Hinweis. Bleibt eine
          // Vorgangszeile — eine Fehlanzeige ist kein abgerufenes Material.
          groundNote(sourceRegistry, productText('Wolke'), NO_CONNECTION);
          return { connectionCount: 0, connections: [], note: NO_CONNECTION };
        }
        // Die Ordner dürfen die Antwort nicht aufhalten: sie liegen in Qdrant,
        // die Verbindungen in Postgres. Fällt Qdrant aus, ist „diese
        // Verbindungen hast du" immer noch die richtige Antwort — nur ohne das
        // „wofür". Eine Wolke-Frage darf nicht am Notebook-Speicher sterben.
        let folders: AttachedNotebookFolder[] = [];
        let folderNote: string | null = null;
        try {
          folders = await foldersOf(userId);
        } catch (err) {
          log.warn('listNotebookFolders failed', err);
          folderNote =
            'Welche Ordner an Notebooks hängen, ließ sich diesmal nicht laden — die Verbindungen stimmen trotzdem.';
        }
        const connections = active.map((r) => ({
          connectionId: r.connectionId,
          provider: r.providerId,
          label: rootLabel(r),
          host: r.host,
          origin: r.origin,
          folders: folders
            .filter((f) => f.shareLinkId === r.connectionId)
            .map((f) => ({
              folderPath: f.folderPath,
              folderName: f.folderName,
              notebook: f.notebook,
              includeSubfolders: f.includeSubfolders,
            })),
        }));
        groundText(
          sourceRegistry,
          'Verbundene Dateiablagen',
          connections
            .map((c) => {
              if (c.provider === 'google-drive') {
                return `${c.label} (${c.host}) — flach, nur im Google-Dateiwähler ausgewählte Dateien sichtbar`;
              }
              if (c.provider === 'onedrive') return `${c.label} (${c.host}) — Ordner und Dateien`;
              const attached = c.folders.length
                ? c.folders
                    .map((f) => `${f.folderName} (${f.folderPath}) → Notebook „${f.notebook}"`)
                    .join('; ')
                : 'an kein Notebook gehängt';
              return `${c.label} (${c.host}) — ${attached}`;
            })
            .join('\n')
        );
        return {
          connectionCount: connections.length,
          connections,
          ...(folderNote ? { note: folderNote } : {}),
        };
      }

      const picked = pickRoot(roots, connectionId, WRITE_ACTIONS.has(action));
      if ('error' in picked) {
        groundNote(sourceRegistry, productText('Wolke'), picked.error);
        return { error: picked.error };
      }
      const root = picked.root;

      // Ein Freigabe-Link ist keine Pfadangabe. Live nahm das Modell den
      // URL-Pfad eines geposteten Links (`s/<token>`) als `path` für `read` —
      // der lief dann mit dem Token der GESPEICHERTEN Verbindung gegen einen
      // fremden Share und scheiterte als nichtssagender 401.
      if ((action === 'list' || action === 'read') && path && looksLikeCloudSharePath(path)) {
        const message =
          'Das ist ein Freigabe-Link, kein Dateipfad. Eine neue Freigabe verbindest du mit action="add_connection" und link="<URL>" (oder prüfst sie mit test_connection); Pfade kommen aus einer list-Antwort.';
        groundNote(sourceRegistry, productText('Wolke'), message);
        return { error: message };
      }

      if (WRITE_ACTIONS.has(action)) {
        return runWriteAction({
          ctx,
          root,
          userId,
          args: args as WriteArgs,
          writer: ctx.writer ?? nextcloudShareWriter,
          artifactFiles: ctx.artifactFiles ?? artifactToFiles,
        });
      }

      try {
        if (action === 'tree') {
          const listing = await providerFor(root.providerId).list(root, path ?? '', {
            recursive: true,
            maxDepth: CLOUD_TREE_MAX_DEPTH,
          });
          const rendered = renderTree(root, path ?? '', listing);
          groundText(
            sourceRegistry,
            `${SERVICE_NAME[root.providerId]}-Struktur: ${rootLabel(root)}${path ? ` / ${path}` : ''}`,
            rendered.outline
          );
          return rendered;
        }

        if (action === 'test_connection') {
          const result = await providerFor(root.providerId).test(root);
          const note = result.ok
            ? `„${rootLabel(root)}" ist erreichbar${result.entryCount != null ? ` (${result.entryCount} Einträge)` : ''}.`
            : `„${rootLabel(root)}" antwortet nicht. ${reasonFor(root, result.errorCode ?? 'unknown')}`;
          groundNote(sourceRegistry, `${SERVICE_NAME[root.providerId]}-Verbindung geprüft`, note);
          return { ...result, note };
        }

        if (action === 'list') {
          const listing = await providerFor(root.providerId).list(root, path ?? '', { recursive });
          const rendered = renderListing(root, path ?? '', listing);
          groundListing(
            sourceRegistry,
            `${SERVICE_NAME[root.providerId]}: ${rootLabel(root)}${path ? ` / ${path}` : ''}`,
            rendered,
            listing.note ?? 'Der Ordner ist leer.'
          );
          return rendered;
        }

        if (action === 'find') {
          if (!name?.trim() && !extensions?.length) {
            return { error: 'find braucht einen name oder extensions.' };
          }
          const listing = await providerFor(root.providerId).find(root, {
            ...(name?.trim() ? { name: name.trim() } : {}),
            ...(extensions?.length ? { extensions } : {}),
            ...(path?.trim() ? { path: path.trim() } : {}),
          });
          const rendered = renderListing(root, path ?? '', listing);
          groundListing(
            sourceRegistry,
            `${SERVICE_NAME[root.providerId]}-Suche: ${name ?? extensions?.join(', ')}`,
            rendered,
            listing.note ? `kein Treffer. ${listing.note}` : 'kein Treffer'
          );
          return rendered;
        }

        if (action === 'search') {
          if (!query?.trim()) return { error: 'search braucht eine query mit Stichwörtern.' };
          const result = await searchCloudContents({
            provider: providerFor(root.providerId),
            root,
            path: path ?? '',
            query,
            ...(extensions?.length ? { extensions } : {}),
          });
          if (result.terms.length === 0) {
            return { error: 'Die query enthält keine Stichwörter mit mindestens zwei Zeichen.' };
          }
          return renderContentSearch(root, path ?? '', result, sourceRegistry);
        }

        // read
        if (!path?.trim()) return { error: 'read braucht einen path.' };
        const download = await providerFor(root.providerId).read(root, path);
        const fileName = download.name ?? path.split('/').filter(Boolean).pop() ?? path;
        // Findet die OCR in einem Scan keine Schrift, wirft sie statt leeren
        // Text zu liefern — beides heißt hier dasselbe (#6823).
        const text = await extractTextFromFile({
          buffer: download.buffer,
          mimetype: download.mimeType ?? 'application/octet-stream',
          originalname: fileName,
          size: download.size,
        }).catch((err: unknown) => {
          if (err instanceof NoTextExtractedError) return '';
          throw err;
        });
        if (!text.trim()) {
          const message = `Aus „${fileName}" ließ sich kein Text gewinnen — das Format wird nicht unterstützt oder die Datei ist leer.`;
          groundNote(sourceRegistry, SERVICE_NAME[root.providerId], message);
          return { error: message };
        }
        const chunks = chunkText(text);
        const sources = sourceRegistry.register(
          chunks.map((content, idx): SearchResult => ({
            source: `wolke:${root.connectionId}:${path}`,
            title: fileName,
            content,
            relevance: 0.7,
            chunkIndex: idx,
          }))
        );
        return {
          file: fileName,
          connection: rootLabel(root),
          resultCount: chunks.length,
          sources: sources ?? '',
          ...(text.length > READ_CHUNK_CHARS * READ_MAX_CHUNKS
            ? { note: 'Die Datei ist länger als der gelesene Ausschnitt.' }
            : {}),
        };
      } catch (err) {
        log.warn(`[cloud_files] ${action} failed`, err);
        // Der Status kommt als `NextcloudHttpError` durch alle Re-Wraps des
        // Clients — hier wird er zur Handlungsanweisung. Ohne die Erdung als
        // Vorgangsnotiz sieht der Schreiber im split-Modus vom Fehlschlag
        // NICHTS und erfindet eine Begründung („ich kann keine externen Links
        // lesen" — live am 06.09.2026).
        if (err instanceof CloudAccessError) {
          const message = `${SERVICE_NAME[root.providerId]}-Zugriff auf „${rootLabel(root)}" fehlgeschlagen: ${err.message}`;
          groundNote(
            sourceRegistry,
            `${SERVICE_NAME[root.providerId]}-Zugriff fehlgeschlagen`,
            message
          );
          const errorCode =
            err.kind === 'reauth' ? 'forbidden' : err.kind === 'not_found' ? 'not_found' : null;
          return { error: message, ...(errorCode ? { errorCode } : {}) };
        }
        const code = classifyWebdavStatus(statusOf(err), davMessageOf(err));
        const detail =
          code === 'not_found'
            ? 'Die Datei oder der Ordner wurde unter diesem Pfad nicht gefunden — prüfe den Pfad mit action="list".'
            : code === 'unknown'
              ? errMessage(err)
              : CLOUD_ERROR_REASONS[code];
        const message = `${SERVICE_NAME[root.providerId]}-Zugriff auf „${rootLabel(root)}" fehlgeschlagen: ${detail}`;
        groundNote(
          sourceRegistry,
          `${SERVICE_NAME[root.providerId]}-Zugriff fehlgeschlagen`,
          message
        );
        return { error: message, ...(code !== 'unknown' ? { errorCode: code } : {}) };
      }
    },
  });
}

/**
 * Eine Verbindung anlegen — die einzige Aktion mit Wirkung.
 *
 * Erst prüfen, DANN fragen: die Zahl der Einträge steht auf der
 * Bestätigungskarte, damit die Person sieht, was sie freigibt. Gespeichert wird
 * nichts, bevor sie zustimmt; das erledigt `confirmController.executeAction`.
 */
async function addConnection(args: {
  userId: string;
  link: string | undefined;
  label: string | undefined;
  provider: CloudFileProvider;
  sse: SSEWriter;
  threadId: string | null;
  sourceRegistry: SourceRegistry;
  state: ChatGraphState;
}): Promise<Record<string, unknown>> {
  const { link, label, provider, sse, threadId, userId, sourceRegistry, state } = args;
  const raw = link?.trim();
  if (!raw) return { error: 'add_connection braucht den Freigabe-Link (link).' };

  let host: string;
  try {
    host = new URL(raw).host;
  } catch {
    return { error: 'Das ist keine gültige URL.' };
  }

  const test = await provider.test({ link: raw });
  if (!test.ok) {
    const note = CLOUD_ERROR_REASONS[test.errorCode ?? 'unknown'];
    groundNote(sourceRegistry, productText('Wolke-Link nicht nutzbar'), note);
    return { ok: false, errorCode: test.errorCode ?? 'unknown', note };
  }

  const pending: PendingAction = {
    actionId: newActionId(),
    threadId: threadId ?? '',
    userId,
    title: productText('Wolke-Verbindung hinzufügen'),
    preview: `${host} verbinden${label?.trim() ? ` als „${label.trim()}"` : ''}`,
    createdAt: Date.now(),
    type: 'add_cloud_connection',
    payload: {
      shareLink: raw,
      label: label?.trim() || null,
      host,
      entryCount: test.entryCount ?? null,
    },
  };
  if (!threadId) {
    const direct = await maybeRunHeadlessDirectWrite(state, threadId, pending);
    if (direct) {
      groundNote(sourceRegistry, productText('Wolke verbinden'), 'ok' in direct ? direct.note : '');
      return direct;
    }
    return { error: 'Verbinden ist in diesem Kontext nicht möglich.' };
  }
  await emitToolConfirmAction(sse, pending, [
    { key: productText('Wolke'), value: host },
    ...(label?.trim() ? [{ key: 'Name', value: label.trim() }] : []),
    ...(test.entryCount != null
      ? [{ key: 'Inhalt', value: `${test.entryCount} Einträge im Wurzelordner` }]
      : []),
    {
      key: 'Zugriff',
      value: productText('lesend (Ablegen lässt sich unter Einstellungen → Wolke einschalten)'),
    },
  ]);
  const note = `Der Link zu ${host} funktioniert. Bestätigung zum Hinzufügen angefordert.`;
  groundNote(sourceRegistry, productText('Wolke verbinden'), note);
  return awaitingConfirmation(note);
}

/**
 * Die Ordnerstruktur als eingerückte Liste: nur Ordner, je Ordner die Zahl der
 * Dateien und ein paar Namen. Eine volle `list`-Antwort mit 1000 Dateizeilen
 * verdeckt genau das, was zum Aufräumen gebraucht wird.
 */
function renderTree(
  root: CloudRoot,
  base: string,
  listing: CloudListing
): {
  connectionId: string;
  connection: string;
  path: string;
  folderCount: number;
  fileCount: number;
  outline: string;
  note?: string;
} {
  const prefix = base.replace(/^\/+|\/+$/g, '');
  const folders = new Set<string>([prefix]);
  for (const f of listing.folders ?? []) folders.add(f.replace(/^\/+|\/+$/g, ''));
  const files = new Map<string, string[]>();
  for (const e of listing.entries) {
    const p = e.path.replace(/^\/+|\/+$/g, '');
    if (e.isDirectory) {
      folders.add(p);
      continue;
    }
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
    folders.add(dir);
    files.set(dir, [...(files.get(dir) ?? []), e.name]);
  }
  const sorted = [...folders]
    .filter((f) => f === prefix || f.startsWith(prefix ? `${prefix}/` : ''))
    .sort();
  const shown = sorted.slice(0, TREE_MAX_FOLDERS);
  const depthOf = (f: string) =>
    f === prefix ? 0 : f.slice(prefix ? prefix.length + 1 : 0).split('/').length;
  const lines = shown.map((f) => {
    const names = files.get(f) ?? [];
    const label = f === prefix ? `${prefix || '/'}` : `${f.split('/').pop()}/`;
    const sample = names.slice(0, TREE_FILES_PER_FOLDER).join(', ');
    const more = names.length > TREE_FILES_PER_FOLDER ? ', …' : '';
    return `${'  '.repeat(depthOf(f))}${label} (${names.length} ${names.length === 1 ? 'Datei' : 'Dateien'})${sample ? `: ${sample}${more}` : ''}`;
  });
  const notes: string[] = [];
  if (sorted.length > shown.length)
    notes.push(`Nur die ersten ${shown.length} von ${sorted.length} Ordnern sind aufgeführt.`);
  if (listing.truncated)
    notes.push(
      'Der Ordner enthält mehr Dateien, als ein Durchlauf erfasst — Zahlen sind unvollständig.'
    );
  if (listing.depthLimited)
    notes.push(`Ordner unterhalb von ${CLOUD_TREE_MAX_DEPTH} Ebenen wurden nicht geöffnet.`);
  if (listing.note) notes.push(listing.note);
  return {
    connectionId: root.connectionId,
    connection: rootLabel(root),
    path: prefix || '/',
    folderCount: sorted.length,
    fileCount: listing.entries.filter((e) => !e.isDirectory).length,
    outline: [lines.join('\n'), ...notes].join('\n\n'),
    ...(notes.length ? { note: notes.join(' ') } : {}),
  };
}

interface WriteArgs {
  action: 'create_folder' | 'save' | 'save_artifact' | 'rename' | 'move' | 'reorganize';
  path?: string | undefined;
  name?: string | undefined;
  content?: string | undefined;
  newName?: string | undefined;
  targetPath?: string | undefined;
  artifactKind?: SavableArtifactKind | undefined;
  artifactId?: string | undefined;
  operations?: CloudWriteOp[] | undefined;
  /** Nur über MCP (`extraShape`): die Zustimmung der Person im Zweischritt. */
  confirm?: boolean | undefined;
}

/**
 * Schreiben in eine Wolke-Verbindung. Neues entsteht direkt; was Vorhandenes
 * verändert (umbenennen, verschieben, aufräumen), zeigt im Chat erst eine
 * Karte mit allen Schritten und verlangt über MCP `confirm=true`. Ohne Person
 * am Lauf (Hintergrund-Aufgabe ohne Schreib-Opt-in) wird gar nicht geschrieben.
 */
async function runWriteAction(opts: {
  ctx: CloudToolCtx;
  root: CloudRoot;
  userId: string;
  args: WriteArgs;
  writer: NonNullable<CloudToolCtx['writer']>;
  artifactFiles: typeof artifactToFiles;
}): Promise<Record<string, unknown>> {
  const { ctx, root, userId, args, writer, artifactFiles } = opts;
  const { state, sse, threadId, sourceRegistry } = ctx;
  const where = rootLabel(root);
  const fail = (message: string) => {
    groundNote(sourceRegistry, productText('Wolke-Ablage'), message);
    return { error: message };
  };
  // Doppelt zum Writer: ein geteilter Ordner gehört jemand anderem, egal was
  // an der Wurzel steht.
  if (root.writable !== true || root.origin !== 'own') {
    return fail(
      root.origin === 'group'
        ? productText`„${where}" ist über ein Projekt geteilt — dort legt der Grünerator nichts ab. Schreiben geht nur in eigenen Verbindungen.`
        : `In „${where}" ist das Ablegen nicht eingeschaltet. ${NO_WRITABLE_CONNECTION}`
    );
  }
  const isMcp = state.confirmMode === 'mcp';
  const interactive = isMcp || !!threadId;
  if (!interactive && state.headlessAllowWrites !== true) {
    return fail(productText('In die Wolke wird in diesem Kontext nichts geschrieben.'));
  }

  // Verändern: eine Liste von Schritten, eine Zustimmung.
  if (args.action === 'rename' || args.action === 'move' || args.action === 'reorganize') {
    let operations: CloudWriteOp[];
    if (args.action === 'rename') {
      if (!args.path?.trim() || !args.newName?.trim())
        return fail('rename braucht path und newName.');
      operations = [{ op: 'rename', path: args.path, newName: args.newName }];
    } else if (args.action === 'move') {
      if (!args.path?.trim() || !args.targetPath?.trim())
        return fail('move braucht path und targetPath.');
      operations = [{ op: 'move', from: args.path, to: args.targetPath }];
    } else {
      if (!args.operations?.length) return fail('reorganize braucht operations.');
      operations = args.operations;
    }
    const steps = operations.map(describeOp);
    if (isMcp) {
      const stop = confirmGate({
        state,
        threadId,
        confirm: args.confirm === true,
        question: productText`Soll der Grünerator in „${where}" diese ${steps.length} Schritt(e) ausführen?\n${steps.map((s) => `- ${s}`).join('\n')}`,
      });
      if (stop) return stop;
      try {
        const result = await writer.reorganize(root, operations);
        const note = summarizeReorganize(result, where);
        groundNote(sourceRegistry, productText('Wolke umsortiert'), note);
        return {
          ok: !result.failed,
          note,
          done: result.done,
          ...(result.failed ? { failed: result.failed } : {}),
        };
      } catch (err) {
        return fail(describeWriteError(err));
      }
    }
    if (!threadId)
      return fail('Umbenennen und Verschieben gibt es nur mit Bestätigung durch die Person.');
    const pending: PendingAction = {
      actionId: newActionId(),
      threadId,
      userId,
      title: productText('Wolke-Ordner umsortieren'),
      preview: `${steps.length} Schritt${steps.length === 1 ? '' : 'e'} in „${where}"`,
      createdAt: Date.now(),
      type: 'wolke_reorganize',
      payload: { connectionId: root.connectionId, connectionLabel: where, operations },
    };
    await emitToolConfirmAction(sse, pending, [
      { key: productText('Wolke'), value: where },
      ...steps.slice(0, 20).map((s, i) => ({ key: `Schritt ${i + 1}`, value: s })),
      ...(steps.length > 20 ? [{ key: '…', value: `und ${steps.length - 20} weitere` }] : []),
    ]);
    const note = `Bestätigung für ${steps.length} Schritt(e) in „${where}" angefordert — noch ist nichts geändert.`;
    groundNote(sourceRegistry, productText('Wolke umsortieren'), note);
    return awaitingConfirmation(note);
  }

  try {
    if (args.action === 'create_folder') {
      if (!args.path?.trim()) return fail('create_folder braucht path.');
      const res = await writer.createFolder(root, args.path);
      const note = res.created
        ? `Ordner „${res.path}" in „${where}" angelegt.`
        : `Ordner „${res.path}" gab es in „${where}" schon.`;
      groundNote(sourceRegistry, productText('Wolke-Ablage'), note);
      return { ok: true, path: res.path, created: res.created, note };
    }

    if (args.action === 'save') {
      if (!args.name?.trim() || args.content == null) return fail('save braucht name und content.');
      const fileName = /\.[a-z0-9]{1,5}$/i.test(args.name.trim())
        ? args.name.trim()
        : `${args.name.trim()}.md`;
      const mime = fileName.toLowerCase().endsWith('.txt') ? 'text/plain' : 'text/markdown';
      const res = await writer.saveFile(
        root,
        args.path ?? '',
        fileName,
        Buffer.from(args.content, 'utf8'),
        mime
      );
      const note = `„${res.path}" in „${where}" abgelegt.`;
      groundNote(sourceRegistry, productText('Wolke-Ablage'), note);
      return { ok: true, path: res.path, note };
    }

    // save_artifact
    if (!args.artifactKind || !args.artifactId?.trim()) {
      return fail('save_artifact braucht artifactKind und artifactId.');
    }
    let files: ArtifactFile[];
    try {
      files = await artifactFiles(userId, { kind: args.artifactKind, id: args.artifactId.trim() });
    } catch (err) {
      if (err instanceof ArtifactFileError) return fail(err.message);
      throw err;
    }
    const saved: string[] = [];
    for (const f of files) {
      saved.push((await writer.saveFile(root, args.path ?? '', f.name, f.buffer, f.mimeType)).path);
    }
    const note = `In „${where}" abgelegt: ${saved.join(', ')}.`;
    groundNote(sourceRegistry, productText('Wolke-Ablage'), note);
    return { ok: true, paths: saved, note };
  } catch (err) {
    log.warn(`[cloud_files] ${args.action} failed`, err);
    return fail(`Ablegen in „${where}" fehlgeschlagen: ${describeWriteError(err)}`);
  }
}
