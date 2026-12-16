/**
 * Board-Karten lesen, die Web-Board und Server gleich verstehen müssen:
 * welche Status-Spalte „Erledigt" ist und wem eine Karte zugewiesen ist.
 *
 * Reine Funktionen über strukturelle Typen, damit weder das Web an den
 * Server-Typen (`BoardService.FieldDef`) noch der Server an den Web-Typen hängt.
 * Das Web-Board (`features/boards/utils/taskDone.ts`) und das Tagesbriefing
 * (`apps/api/services/boards/myOpenCards.ts`) lesen beide von hier.
 */

/**
 * Die festen Feld-Ids eines Kanban-Boards (F0: stehen in gespeicherten Board-Dokumenten).
 * `END_DATE` wird nicht mit neuen Boards angelegt, die Zelle entsteht erst beim Setzen.
 */
export const BOARD_FIELD_IDS = {
  TITLE: 'field-title',
  STATUS: 'field-status',
  DESCRIPTION: 'field-description',
  DUE_DATE: 'field-due-date',
  LABELS: 'field-labels',
  ASSIGNEE: 'field-assignee',
  LINKED_DOCS: 'field-linked-docs',
  COMMENTS: 'field-comments',
  CHECKLIST: 'field-checklist',
  RECURRENCE: 'field-recurrence',
  END_DATE: 'field-end-date',
} as const;

/** Die Spalten-Id des Status-Felds. */
export const BOARD_STATUS_FIELD_ID = BOARD_FIELD_IDS.STATUS;

export interface BoardStatusOption {
  id: string;
  name: string;
  isDone?: boolean | undefined;
}

interface BoardFieldLike {
  id: string;
  typeOptions?: unknown;
}

// Boards created before `isDone` existed: the default board, the templates and the
// chat-built boards (status-1/status-2 named "Erledigt").
const LEGACY_DONE_IDS = new Set(['status-done', 'status-erledigt']);
const LEGACY_DONE_NAMES = new Set(['erledigt', 'done', 'fertig', 'abgeschlossen']);

function isStatusOption(value: unknown): value is BoardStatusOption {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return typeof o['id'] === 'string' && typeof o['name'] === 'string';
}

/** Die Optionen des Status-Felds, oder `[]` ohne Status-Feld. */
export function boardStatusOptions(fields: readonly BoardFieldLike[]): BoardStatusOption[] {
  const field = fields.find((f) => f.id === BOARD_STATUS_FIELD_ID);
  const options = (field?.typeOptions as { options?: unknown } | undefined)?.options;
  return Array.isArray(options) ? options.filter(isStatusOption) : [];
}

/**
 * Die Id der Erledigt-Spalte: die ausdrücklich markierte (`isDone`), sonst eine
 * Alt-Spalte per Id oder Name — außer sie ist ausdrücklich als nicht erledigt
 * markiert (`isDone: false`).
 */
export function getBoardDoneStatusId(fields: readonly BoardFieldLike[]): string | null {
  return doneIdOfOptions(boardStatusOptions(fields));
}

function doneIdOfOptions(options: readonly BoardStatusOption[]): string | null {
  const explicit = options.find((o) => o.isDone === true);
  if (explicit) return explicit.id;
  const legacy = options.find(
    (o) =>
      o.isDone !== false &&
      (LEGACY_DONE_IDS.has(o.id) || LEGACY_DONE_NAMES.has(o.name.trim().toLowerCase()))
  );
  return legacy?.id ?? null;
}

/**
 * Schreibt die heutige Erledigt-Antwort als ausdrückliche `isDone`-Marken, wenn noch
 * keine Option eine trägt. Vor jedem Umbenennen einer Status-Spalte nötig: auf einem
 * Alt-Board erkennt `getBoardDoneStatusId` die Erledigt-Spalte nur am Namen, ein
 * Umbenennen verschöbe oder löschte sie sonst still (#6680).
 */
export function withExplicitBoardDone<T extends BoardStatusOption>(options: readonly T[]): T[] {
  if (options.some((o) => o.isDone === true)) return [...options];
  const doneId = doneIdOfOptions(options);
  return options.map((o) => ({ ...o, isDone: o.id === doneId }));
}

/**
 * Board-Zeilen und -Felder liegen als ganze JSON-Werte im Y.Array und werden per
 * `delete` + `insert` ersetzt. Ersetzen zwei Clients denselben Eintrag gleichzeitig,
 * führt Yjs beide Löschungen zusammen und behält BEIDE Einfügungen: zwei Einträge mit
 * derselben Id (#6681). Gelesen wird deshalb nur der erste je Id — die Reihenfolge im
 * Y.Array ist auf jedem Client dieselbe, also sehen alle denselben Gewinner.
 */
export function dedupeBoardEntries<T>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const id = (item as { id?: unknown } | null)?.id;
    if (typeof id !== 'string') return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Das Stück eines `Y.Array`, das `replaceBoardEntry` braucht (shared hängt nicht an yjs-Typen). */
export interface BoardYArrayLike {
  toJSON(): unknown[];
  delete(index: number, length?: number): void;
  insert(index: number, content: unknown[]): void;
  push(content: unknown[]): void;
}

/**
 * Ersetzt den Eintrag mit `id` im Y.Array durch `next` — und räumt dabei jede Dublette
 * derselben Id ab (#6681), sodass der nächste Schreiber ein gespaltenes Board heilt.
 * Fehlt die Id, wird `next` angehängt, wenn `appendIfMissing` gesetzt ist.
 * Im Aufrufer innerhalb einer Transaktion aufrufen.
 */
export function replaceBoardEntry(
  yArray: BoardYArrayLike,
  id: string,
  next: unknown,
  appendIfMissing = false
): boolean {
  const indices = yArray
    .toJSON()
    .flatMap((item, i) => ((item as { id?: unknown } | null)?.id === id ? [i] : []));
  const first = indices[0];
  if (first === undefined) {
    if (appendIfMissing) yArray.push([next]);
    return appendIfMissing;
  }
  for (const index of indices.slice(1).reverse()) yArray.delete(index, 1);
  yArray.delete(first, 1);
  yArray.insert(first, [next]);
  return true;
}

/** Entfernt jeden Eintrag mit `id` (auch Dubletten) aus dem Y.Array. */
export function removeBoardEntry(yArray: BoardYArrayLike, id: string): void {
  const items = yArray.toJSON();
  for (let i = items.length - 1; i >= 0; i--) {
    if ((items[i] as { id?: unknown } | null)?.id === id) yArray.delete(i, 1);
  }
}

/**
 * Die Personen-Ids aus der Zuständigkeitszelle. Liest jede Form, die die Zelle
 * je hatte (JSON-Array, einzelnes Objekt); ein nackter Anzeigename trägt keine
 * Id und zählt nicht. Agenten-Zuweisungen (`agentId`) sind keine Personen.
 */
export function boardAssigneeUserIds(raw: unknown): string[] {
  if (typeof raw !== 'string' || raw === '') return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  return items.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const a = item as Record<string, unknown>;
    const agentId = a['agentId'];
    if (typeof agentId === 'string' && agentId) return [];
    const id = a['id'];
    return typeof id === 'string' && id ? [id] : [];
  });
}

/**
 * Ein Eintrag der Zuständigkeitszelle in der Form, die das Web-Board schreibt
 * (`CardAssignee` in `apps/web/src/features/boards/types.ts`): Profil-Id, Name,
 * Avatar; bei Agenten zusätzlich `agentId`.
 */
export interface BoardAssignee {
  id: string;
  name: string;
  avatarRobotId: number;
  agentId?: string;
}

/**
 * Alle Einträge der Zuständigkeitszelle, auch die ohne Id. Ein nackter Name
 * (so schrieb der Chat bis 11/2026) wird zu `{ id: '' }`, damit ein Ändern ihn
 * nicht still verwirft.
 */
export function parseBoardAssignees(raw: unknown): BoardAssignee[] {
  if (typeof raw !== 'string' || raw.trim() === '') return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [{ id: '', name: raw.trim(), avatarRobotId: 1 }];
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  return items.flatMap((item): BoardAssignee[] => {
    if (!item || typeof item !== 'object') return [];
    const a = item as Record<string, unknown>;
    const name = typeof a['name'] === 'string' ? a['name'] : '';
    const id = typeof a['id'] === 'string' ? a['id'] : '';
    if (!name && !id) return [];
    const avatar = typeof a['avatarRobotId'] === 'number' ? a['avatarRobotId'] : 1;
    const agentId = typeof a['agentId'] === 'string' && a['agentId'] ? a['agentId'] : null;
    return [{ id, name, avatarRobotId: avatar, ...(agentId ? { agentId } : {}) }];
  });
}

/** Zellenwert wie im Web (`serializeAssignees`): JSON-Array, leer = `''`. */
export function serializeBoardAssignees(assignees: readonly BoardAssignee[]): string {
  return assignees.length ? JSON.stringify(assignees) : '';
}

export type BoardAssigneeChange =
  | { mode: 'add'; person: BoardAssignee }
  | { mode: 'replace'; person: BoardAssignee | null }
  | { mode: 'remove'; person: BoardAssignee };

/**
 * Die Zuständigen nach einer Änderung. `add` hängt an (eine Karte kann mehrere
 * Zuständige haben), `replace` ersetzt alle (`null` leert), `remove` nimmt die
 * Person heraus. Verglichen wird über die Id, bei Alt-Einträgen ohne Id über den Namen.
 */
export function applyBoardAssigneeChange(
  current: readonly BoardAssignee[],
  change: BoardAssigneeChange
): BoardAssignee[] {
  if (change.mode === 'replace') return change.person ? [change.person] : [];
  const target = change.person;
  const same = (a: BoardAssignee) =>
    target.id
      ? a.id === target.id
      : !a.id && a.name.trim().toLowerCase() === target.name.trim().toLowerCase();
  if (change.mode === 'remove') return current.filter((a) => !same(a));
  return current.some(same) ? [...current] : [...current, target];
}

/**
 * Die Spalten-Id zu einem Status, genannt per Id oder Name. Das Web sortiert
 * Karten über die Id ein; ein roher Name landet in „Ohne Status".
 */
export function resolveBoardStatusId(
  fields: readonly BoardFieldLike[],
  status: string
): string | null {
  const options = boardStatusOptions(fields);
  const byId = options.find((o) => o.id === status);
  if (byId) return byId.id;
  const wanted = status.trim().toLowerCase();
  return options.find((o) => o.name.toLowerCase() === wanted)?.id ?? null;
}

/** Spaltenfarben des Boards; `transparent` (Index 0) bekommt keine neue Spalte. */
export const BOARD_COLUMN_COLORS = [
  'transparent',
  '#7c9885',
  '#c9a0a0',
  '#b4a0c9',
  '#c4b08b',
  '#8da4bf',
  '#d4a07a',
  '#a0c9a8',
  '#c9b0c0',
] as const;

/** Labelfarben des Boards, in der Reihenfolge, in der neue Labels sie bekommen. */
export const BOARD_LABEL_COLORS = [
  '#7c9885',
  '#c9a0a0',
  '#b4a0c9',
  '#c4b08b',
  '#d4a07a',
  '#8da4bf',
  '#a0c9a8',
  '#c9b0c0',
] as const;

/** Der Id-Teil aus einem Spalten- oder Labelnamen, wie das Web ihn bildet. */
export function boardOptionSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 24) || 'x'
  );
}

export interface BoardColumnsAddResult {
  /** Das Status-Feld mit den neuen Optionen; ersetzt `fields[index]`. */
  field: BoardFieldLike & Record<string, unknown>;
  index: number;
  added: BoardStatusOption[];
  /** Namen, die es als Spalte schon gab — nichts geschrieben. */
  existing: string[];
}

/**
 * Neue Spalten (Optionen des Status-Felds) hinten anhängen, wie das Web sie anlegt:
 * Id `status-<slug>-<zufall>`, Farbe reihum. Ein Name, den es schon gibt (ohne
 * Groß-/Kleinschreibung), bleibt eine Spalte. Schreibt nichts; `null` = kein Status-Feld.
 */
export function addBoardStatusColumns(
  fields: readonly (BoardFieldLike & Record<string, unknown>)[],
  names: readonly string[]
): BoardColumnsAddResult | null {
  const index = fields.findIndex((f) => f.id === BOARD_STATUS_FIELD_ID);
  if (index === -1) return null;
  const statusField = fields[index] as BoardFieldLike & Record<string, unknown>;
  const typeOptions = (statusField.typeOptions ?? {}) as Record<string, unknown>;
  const options: Array<BoardStatusOption & { color?: string }> = [...boardStatusOptions(fields)];
  const added: BoardStatusOption[] = [];
  const existing: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const lc = name.toLowerCase();
    if (options.some((o) => o.name.trim().toLowerCase() === lc)) {
      existing.push(name);
      continue;
    }
    const palette = BOARD_COLUMN_COLORS.length - 1;
    const option = {
      id: `status-${boardOptionSlug(name)}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      color: BOARD_COLUMN_COLORS[(options.length % palette) + 1] as string,
    };
    options.push(option);
    added.push(option);
  }
  return {
    field: { ...statusField, typeOptions: { ...typeOptions, options } },
    index,
    added,
    existing,
  };
}

/** Eine Karten-Zeile im `Y.Array('rows')`: einfaches JSON, nie `Y.Map` (#6274). */
export interface BoardRowJson {
  id: string;
  cells: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
}

/**
 * Eine neue Karte, wie Chat, MCP und Board-Agent sie anlegen. `assignee` ist eine
 * aufgelöste Person oder — nur noch für den MCP-Weg — ein Freitext-Name.
 */
export interface NewBoardCard {
  /** Vom Aufrufer gewählt, wenn er die Karte danach weiter braucht. */
  id?: string;
  title: string;
  /** Spalten-Id oder -Name. */
  status?: string;
  description?: string;
  /** `YYYY-MM-DD` oder `null`. */
  dueDate?: string | null;
  assignee?: BoardAssignee | string | null;
}

function isAssigneeObject(v: unknown): v is BoardAssignee {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const a = v as Record<string, unknown>;
  return typeof a['id'] === 'string' && a['id'] !== '' && typeof a['name'] === 'string';
}

const optionalString = (v: unknown) => v === undefined || typeof v === 'string';

export function isNewBoardCard(v: unknown): v is NewBoardCard {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r['title'] === 'string' &&
    (r['id'] === undefined || (typeof r['id'] === 'string' && r['id'] !== '')) &&
    optionalString(r['status']) &&
    optionalString(r['description']) &&
    (r['dueDate'] === null || optionalString(r['dueDate'])) &&
    (r['assignee'] == null || typeof r['assignee'] === 'string' || isAssigneeObject(r['assignee']))
  );
}

function assigneeCell(value: NewBoardCard['assignee']): string {
  if (typeof value === 'string') return value;
  if (!value) return '';
  return serializeBoardAssignees([
    { id: value.id, name: value.name, avatarRobotId: value.avatarRobotId || 1 },
  ]);
}

/**
 * Die Zeile einer neuen Karte: dieselben sieben Zellen, die Board-Generierung und
 * Server immer geschrieben haben. Ein unbekannter Status bleibt stehen.
 */
export function buildBoardCardRow(
  card: NewBoardCard,
  fields: readonly BoardFieldLike[],
  ctx: { userId: string; now: string; id: string }
): BoardRowJson {
  const status = card.status ?? '';
  return {
    id: ctx.id,
    createdBy: ctx.userId,
    createdAt: ctx.now,
    cells: {
      [BOARD_FIELD_IDS.TITLE]: card.title,
      [BOARD_FIELD_IDS.STATUS]: status ? (resolveBoardStatusId(fields, status) ?? status) : '',
      [BOARD_FIELD_IDS.DESCRIPTION]: card.description ?? '',
      [BOARD_FIELD_IDS.DUE_DATE]: card.dueDate || null,
      [BOARD_FIELD_IDS.LABELS]: [],
      [BOARD_FIELD_IDS.ASSIGNEE]: assigneeCell(card.assignee),
      [BOARD_FIELD_IDS.LINKED_DOCS]: '[]',
    },
  };
}

export interface BoardCardChanges {
  title?: string;
  description?: string;
  /** Ziel-Spalte, per Name oder Id. */
  status?: string;
  /** Die Person kommt aufgelöst (Profil-Id + Name), nie als nackter Name. */
  assignees?: BoardAssigneeChange;
  /** `YYYY-MM-DD`, oder `null` zum Leeren. */
  dueDate?: string | null;
}

export type BoardCardChangeResult =
  | {
      ok: true;
      row: BoardRowJson;
      index: number;
      /** Deutsche Feldnamen in fester Reihenfolge; leer = nichts zu tun. */
      applied: string[];
      /** Profil-Ids, die durch diese Änderung neu zuständig sind. */
      addedAssigneeIds: string[];
      /** Alle Zuständigen danach (Namen), wie das Web sie im Verlauf festhält. */
      assigneeNames: string[];
      cardTitle: string | null;
    }
  | {
      ok: false;
      reason: 'card_not_found' | 'no_cells' | 'unknown_status';
      /** Für die Person geschrieben, darf so angezeigt werden. */
      refusal: string;
    };

/**
 * Eine Kartenänderung, angewendet auf die Zeilen als JSON. Schreibt nichts: der
 * Aufrufer ersetzt `rows[index]` durch `row`, wenn `applied` nicht leer ist.
 */
export function applyBoardCardChanges(
  fields: readonly BoardFieldLike[],
  rows: readonly BoardRowJson[],
  cardId: string,
  boardId: string,
  changes: BoardCardChanges
): BoardCardChangeResult {
  const index = rows.findIndex((row) => row.id === cardId);
  if (index === -1) {
    return {
      ok: false,
      reason: 'card_not_found',
      refusal: `Karte ${cardId} nicht auf Board ${boardId} gefunden. Nimm die Karten-id aus boards_tasks (action="get_cards"), nicht den Titel.`,
    };
  }
  const row = rows[index] as BoardRowJson;
  if (!row.cells || typeof row.cells !== 'object') {
    return { ok: false, reason: 'no_cells', refusal: `Karte ${cardId} hat keine Zellen.` };
  }
  const cells: Record<string, unknown> = { ...row.cells };
  const applied: string[] = [];
  let addedAssigneeIds: string[] = [];
  let assigneeNames: string[] = [];

  if (typeof changes.title === 'string') {
    cells[BOARD_FIELD_IDS.TITLE] = changes.title;
    applied.push('Titel');
  }
  if (typeof changes.description === 'string') {
    cells[BOARD_FIELD_IDS.DESCRIPTION] = changes.description;
    applied.push('Beschreibung');
  }
  if (changes.assignees) {
    const raw = cells[BOARD_FIELD_IDS.ASSIGNEE];
    const before = new Set(boardAssigneeUserIds(raw));
    const next = applyBoardAssigneeChange(parseBoardAssignees(raw), changes.assignees);
    const serialized = serializeBoardAssignees(next);
    if (serialized !== (typeof raw === 'string' ? raw : '')) {
      cells[BOARD_FIELD_IDS.ASSIGNEE] = serialized;
      addedAssigneeIds = boardAssigneeUserIds(serialized).filter((id) => !before.has(id));
      assigneeNames = next.map((a) => a.name);
      applied.push('Zuständig');
    }
  }
  if (changes.status !== undefined) {
    const statusId = resolveBoardStatusId(fields, changes.status);
    if (!statusId) {
      return {
        ok: false,
        reason: 'unknown_status',
        refusal: `Spalte/Status "${changes.status}" existiert nicht auf diesem Board.`,
      };
    }
    cells[BOARD_FIELD_IDS.STATUS] = statusId;
    applied.push('Status');
  }
  if (changes.dueDate !== undefined) {
    cells[BOARD_FIELD_IDS.DUE_DATE] = changes.dueDate;
    applied.push('Fällig');
  }

  const title = cells[BOARD_FIELD_IDS.TITLE];
  return {
    ok: true,
    row: { ...row, cells },
    index,
    applied,
    addedAssigneeIds,
    assigneeNames,
    cardTitle: typeof title === 'string' && title.trim() ? title : null,
  };
}

export interface BoardChecklistItem {
  id: string;
  text: string;
  done: boolean;
  doneBy?: string;
  doneAt?: string;
  assignee?: unknown;
}

export interface BoardChecklistGroup {
  id: string;
  title: string;
  items: BoardChecklistItem[];
}

/** Die Checklisten einer Karte (Zelle `field-checklist`, JSON), tolerant wie das Web liest. */
export function parseBoardChecklists(raw: unknown): BoardChecklistGroup[] {
  if (typeof raw !== 'string' || raw === '') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is BoardChecklistGroup =>
        !!g && typeof g === 'object' && 'id' in g && Array.isArray((g as { items?: unknown }).items)
    );
  } catch {
    return [];
  }
}

export interface BoardLinkedDoc {
  id: string;
  title: string;
}

/** Die verknüpften Dokumente einer Karte (Zelle `field-linked-docs`, JSON). */
export function parseBoardLinkedDocs(raw: unknown): BoardLinkedDoc[] {
  if (typeof raw !== 'string' || raw === '') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (d): d is BoardLinkedDoc =>
        !!d &&
        typeof d === 'object' &&
        typeof (d as { id?: unknown }).id === 'string' &&
        typeof (d as { title?: unknown }).title === 'string'
    );
  } catch {
    return [];
  }
}
