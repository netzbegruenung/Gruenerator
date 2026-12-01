import { PDF_YDOC_KEYS } from '@gruenerator/contracts/pdf-editor-ydoc';
import { hasWhiteboardPage, whiteboardTexts } from '@gruenerator/shared/boards/whiteboardDoc';
import { escapeHtml } from '@gruenerator/shared/utils';
import * as Y from 'yjs';

/**
 * Real-data card previews for the non-BlockNote collaborative subtypes. Each
 * extractor reads the live Y.Doc and produces a compact preview the list
 * cards can render: sheets → a small HTML <table> (the frontend's
 * parseTablePreview already understands it), presentations → an <ol> of slide
 * titles, boards (kanban columns, whiteboard texts) → a JSON fragment merged into the board's `content` metadata
 * (that column stores `{ board_type }` JSON, not HTML).
 *
 * Y.Doc key names are duplicated from @gruenerator/contracts
 * (sheetsYdoc.ts / presentationsYdoc.ts) and the boards feature — per
 * CLAUDE.md the Hocuspocus service keeps zero cross-package deps beyond
 * @gruenerator/shared. Whiteboard texts come from `@gruenerator/shared`
 * (`whiteboardTexts`, `hasWhiteboardPage`); only a page with configId
 * 'whiteboard' makes a ggraphic doc a board — other canvas docs stay as before.
 */
// Duplicated from @gruenerator/contracts `SITE_YDOC_KEYS.meta` (siteYdoc.ts).
const SITE_META = 'siteMeta';
// Duplicated from the video editor's Y.Doc root types (videoMeta, videoOverlays).
const VIDEO_META = 'videoMeta';
const VIDEO_OVERLAYS = 'videoOverlays';
const SHEET_META = 'sheetMeta';
const SHEET_SNAPSHOT = 'snapshot';
const PRESENTATION_SLIDES = 'slides';
const BOARD_FIELDS = 'fields';
const BOARD_ROWS = 'rows';
// Legacy Excalidraw root (see whiteboardDoc.ts); removed with the Excalidraw cleanup PR.
const BOARD_ELEMENTS = 'elements';
const BOARD_STATUS_FIELD_ID = 'field-status';

const MAX_TABLE_ROWS = 5;
const MAX_TABLE_COLS = 4;
const MAX_SLIDE_TITLES = 8;
const MAX_BOARD_COLUMNS = 4;
const MAX_WHITEBOARD_NOTES = 6;

export type PreviewKind =
  'site' | 'sheets' | 'presentations' | 'board' | 'video' | 'pdf' | 'blocknote';

/**
 * Detect the document flavor from the Y.Doc's root types. Checked via
 * `ydoc.share` so detection never instantiates root types on the live
 * document.
 */
export function detectPreviewKind(ydoc: Y.Doc): PreviewKind {
  if (ydoc.share.has(SITE_META)) return 'site';
  if (ydoc.share.has(SHEET_META)) return 'sheets';
  if (ydoc.share.has(PRESENTATION_SLIDES)) return 'presentations';
  if (ydoc.share.has(BOARD_ROWS) || ydoc.share.has(BOARD_ELEMENTS) || hasWhiteboardPage(ydoc)) {
    return 'board';
  }
  if (ydoc.share.has(VIDEO_META)) return 'video';
  if (ydoc.share.has(PDF_YDOC_KEYS.meta)) return 'pdf';
  return 'blocknote';
}

interface UniverCell {
  v?: unknown;
}
type UniverCellRow = Record<string, UniverCell | null | undefined> | null | undefined;
interface UniverWorkbook {
  sheetOrder?: unknown;
  sheets?: Record<string, { cellData?: Record<string, UniverCellRow> | null } | null>;
}

/**
 * First sheet's leading cells as a small HTML table. Reads the workbook
 * snapshot from sheetMeta — at most one compaction interval (~30s idle / 200
 * mutations) behind the live mutation log, which is fine for a card preview.
 */
export function sheetPreviewHtml(ydoc: Y.Doc): string | null {
  const raw = ydoc.getMap<unknown>(SHEET_META).get(SHEET_SNAPSHOT);
  if (typeof raw !== 'string' || !raw) return null;

  let workbook: UniverWorkbook;
  try {
    workbook = JSON.parse(raw) as UniverWorkbook;
  } catch {
    return null;
  }

  const sheets = workbook.sheets ?? {};
  const order = Array.isArray(workbook.sheetOrder)
    ? (workbook.sheetOrder as string[])
    : Object.keys(sheets);
  const cellData = sheets[order[0] ?? '']?.cellData;
  if (!cellData) return null;

  const rows: string[][] = [];
  for (let r = 0; r < MAX_TABLE_ROWS; r++) {
    const rowData = cellData[r];
    const row: string[] = [];
    for (let c = 0; c < MAX_TABLE_COLS; c++) {
      const v = rowData?.[c]?.v;
      row.push(typeof v === 'string' || typeof v === 'number' ? String(v) : '');
    }
    rows.push(row);
  }
  while (rows.length > 1 && rows[rows.length - 1].every((cell) => !cell.trim())) rows.pop();
  if (!rows.some((row) => row.some((cell) => cell.trim() !== ''))) return null;

  const body = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
    .join('');
  return `<table data-preview="sheet">${body}</table>`;
}

/** Slide titles as an ordered list; data-total carries the full deck size. */
export function presentationPreviewHtml(ydoc: Y.Doc): string | null {
  const slides = ydoc.getArray<unknown>(PRESENTATION_SLIDES);
  if (slides.length === 0) return null;

  const titles = slides
    .toArray()
    .slice(0, MAX_SLIDE_TITLES)
    .map((slide) => {
      const title: unknown = slide instanceof Y.Map ? slide.get('title') : null;
      return typeof title === 'string' ? title.trim() : '';
    });
  if (!titles.some(Boolean)) return null;

  const items = titles.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  return `<ol data-preview="slides" data-total="${slides.length}">${items}</ol>`;
}

export interface BoardPreview {
  columns?: Array<{ name: string; count: number }>;
  notes?: string[];
}

/**
 * Kanban: status-field options as columns with card counts. Whiteboard: the
 * first text elements. Both are computed when their roots exist; the frontend
 * picks by board_type.
 */
export function boardPreview(ydoc: Y.Doc): BoardPreview | null {
  const preview: BoardPreview = {};

  if (ydoc.share.has(BOARD_ROWS)) {
    const fields = ydoc.getArray<unknown>(BOARD_FIELDS).toJSON() as Array<{
      id?: string;
      typeOptions?: { options?: Array<{ id?: string; name?: string }> };
    }>;
    const rows = ydoc.getArray<unknown>(BOARD_ROWS).toJSON() as Array<{
      cells?: Record<string, unknown>;
    }>;
    const status = fields.find((f) => f?.id === BOARD_STATUS_FIELD_ID);
    const options = Array.isArray(status?.typeOptions?.options) ? status.typeOptions.options : [];
    if (options.length > 0) {
      const counts = new Map<string, number>();
      for (const row of rows) {
        const value = row?.cells?.[BOARD_STATUS_FIELD_ID];
        if (typeof value === 'string') counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      preview.columns = options.slice(0, MAX_BOARD_COLUMNS).map((option) => ({
        name: typeof option?.name === 'string' ? option.name : '',
        count: counts.get(option?.id ?? '') ?? 0,
      }));
    }
  }

  const notes = whiteboardTexts(ydoc, MAX_WHITEBOARD_NOTES);
  if (notes.length > 0) preview.notes = notes;

  return preview.columns || preview.notes ? preview : null;
}

/** The editor plays clips and images from `/api/share/<token>/preview|stream|download`. */
const SHARE_SRC = /^\/api\/share\/([A-Za-z0-9_-]+)\//;

interface VideoOverlayLike {
  type?: unknown;
  src?: unknown;
  from?: unknown;
  row?: unknown;
}

/**
 * The share token of the clip or image a video project opens on — the earliest
 * on the timeline, the top track on a tie. The Studio shows that file's poster
 * as the project's tile; null when the project holds no Mediathek media.
 */
export function videoPosterShareToken(ydoc: Y.Doc): string | null {
  if (!ydoc.share.has(VIDEO_OVERLAYS)) return null;
  let best: { token: string; from: number; row: number } | null = null;
  for (const raw of ydoc.getMap<unknown>(VIDEO_OVERLAYS).values()) {
    const overlay = raw as VideoOverlayLike | null;
    if (overlay?.type !== 'video' && overlay?.type !== 'image') continue;
    const match = typeof overlay.src === 'string' ? SHARE_SRC.exec(overlay.src) : null;
    if (!match) continue;
    const from = typeof overlay.from === 'number' ? overlay.from : Infinity;
    const row = typeof overlay.row === 'number' ? overlay.row : Infinity;
    if (!best || from < best.from || (from === best.from && row < best.row)) {
      best = { token: match[1]!, from, row };
    }
  }
  return best?.token ?? null;
}
