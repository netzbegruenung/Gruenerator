/**
 * Which embedded surfaces are editors — and get the host's full native editor
 * bar rather than the plain one.
 *
 * The host draws the header natively on every surface. On these, the page
 * reports its title, undo/redo, share and further actions over the bridge
 * (`HOST_CAPABILITY_EDITOR_CHROME`, page side `useNativeEditorBar`), and the bar
 * turns them into buttons and a "…" menu. Everywhere else the bar carries the
 * caller's title and the way out, nothing more.
 *
 * The pages behind these prefixes still draw a bar of their own when the host
 * does not announce the capability — for app binaries that predate it. That
 * bar carries their way out (`useHostAwareBack`, which posts `CLOSE` and so
 * pops this screen); the guard in `hostChrome.vitest.ts` checks each entry
 * here really does have one.
 *
 * The list is a prefix match against the same paths the `web-viewer` callers
 * pass, and a subset of the API's `EMBEDDABLE_PATH_PREFIXES`.
 */
export const SELF_CHROMED_PATH_PREFIXES: readonly string[] = [
  // `BoardInlineHeader` — back arrow, title, presence, board menu.
  '/boards/',
  // The office dispatcher's three editors (text, sheet, presentation), all
  // through the shared `EditorTopBar` with `onBack`.
  '/office/',
  // `CollabCanvasStudioPage` — the canvas editor's menu bar.
  '/studio/canvas/',
  // `SharepicVorlageInstantiatePage` — shows the canvas editor's skeleton while
  // it copies the Vorlage, then replaces itself with `/studio/canvas/:id`.
  '/studio/vorlage/',
  // `NewSharepicPage` — the Studio's format strip: the canvas editor's skeleton
  // while it mints a design, then `/studio/canvas/:id`.
  '/studio/sharepic/neu',
  // `PrintVorlageInstantiatePage` — the same for a print Vorlage.
  '/studio/druck/',
  // `SitesEditPage` — the site editor (`EditorHeader`), with title, undo and publish.
  '/sites/',
  // `ProfilbildEditor` — title, share (downloads) and "Anderes Foto" in the menu.
  '/studio/profilbild',
  // `StickerCreatorPage` — title and save ("Speichern"); the kind toggle stays in the page.
  '/studio/sticker/neu',
];

/** Under a listed prefix, but no editor: the site creator reports no state and keeps its bar. */
const NOT_EDITORS: readonly string[] = ['/sites/erstellen'];

function selfChromedPrefix(path: string): string | null {
  const pathname = path.split('?')[0] ?? '';
  if (NOT_EDITORS.some((prefix) => pathname.startsWith(prefix))) return null;
  return SELF_CHROMED_PATH_PREFIXES.find((prefix) => pathname.startsWith(prefix)) ?? null;
}

/**
 * The path the page shows now, from a navigation the WebView reports; null for another origin
 * and for the login handoff it passes through first. The site creator moves on to the editor
 * without a load, and the bar follows the page, not the path it was opened with.
 */
export function pagePath(url: string, origin: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== origin || parsed.pathname.startsWith('/api/')) return null;
    return parsed.pathname;
  } catch {
    return null;
  }
}

/**
 * The editor bar for an editor, the plain bar (title and close) for anything else. `page` is a
 * page that reports to the bar as an editor does, but has no undo: nothing shows until it reports.
 */
export type HeaderKind = 'editor' | 'page' | 'plain';

/** One meeting or one Terminumfrage, and the pages to review and edit them (`useNativeEditorBar`). */
const REPORTING_PAGE =
  /^\/(?:meetings\/[^/?#]+(?:\/pruefen)?|termine\/[^/?#]+(?:\/bearbeiten)?)\/?(?:[?#]|$)/;

/**
 * Which bar the host draws for this path. Takes the raw `path` param — the
 * prefixes are matched against the pathname alone, so `/boards/abc?tab=archiv`
 * is judged by `/boards/abc`.
 */
export function headerKind(path: string): HeaderKind {
  if (selfChromedPrefix(path) !== null) return 'editor';
  return REPORTING_PAGE.test(path) ? 'page' : 'plain';
}

/**
 * Whether the page is going to draw its own header (`PAGE_CHROME`), known before it loads: the
 * screen then opens without the native bar, which would otherwise show for the seconds until the
 * page reports it and jump away. Boards always do; `/office/` serves several editors, so the
 * caller that knows it opens a text document says so (`chrome: 'page'`, see `doc-editor.tsx`).
 *
 * A guess, not a promise: the first report from the page decides, and without one the native bar
 * comes back after `PAGE_READY_TIMEOUT_MS`.
 */
export function expectsPageChrome(path: string, chrome: string | undefined): boolean {
  return chrome === 'page' || (path.split('?')[0] ?? '').startsWith('/boards/');
}

/** How long after its load a page may take to report before the host shows it as it is. */
export const PAGE_READY_TIMEOUT_MS = 10_000;

/**
 * How the bar's leading button leaves: a back arrow where the page was opened
 * from a native screen it belongs to, a close button everywhere else.
 *
 * The Sites pages are pushed from the native Sites screen, and a meeting or a
 * Terminumfrage from the native list (`isPushedPage`), so leaving them is going
 * back to it; the other surfaces open over whatever started them.
 */
export type LeaveAction = 'back' | 'close';

const BACK_PATH_PREFIXES: readonly string[] = ['/sites/'];

export function leaveAction(path: string): LeaveAction {
  const pathname = path.split('?')[0] ?? '';
  return isPushedPage(path) || BACK_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
    ? 'back'
    : 'close';
}

/**
 * One meeting or one Terminumfrage: opened as a pushed page (`/(focused)/web-page`).
 * Not what lies below them: reviewing and editing are tasks of their own, with a
 * close button and without the edge swipe, which would skip saving the rest.
 */
export function isPushedPage(path: string): boolean {
  return /^\/(?:meetings|termine)\/[^/?#]+\/?(?:[?#]|$)/.test(path);
}

/**
 * One meeting: its only text field is the chat's. There the bar iOS puts over the keyboard
 * (previous, next, done) leads nowhere and takes room from the conversation.
 */
export function hidesKeyboardBar(path: string): boolean {
  return path.startsWith('/meetings/') && isPushedPage(path);
}

/**
 * The shape of the surface behind the WebView, for the loading placeholder.
 *
 * A skeleton is a promise about the layout, so it may only be drawn where the
 * layout is actually known. For the editors it is: each one is a single page
 * with a fixed frame, described where its prefix is listed above. Everything
 * else that reaches this screen is a different page every time — a notebook, a
 * text, a generator form, the template catalogue — and shares nothing but the
 * host bar. Those get `null` and keep a plain spinner; inventing a body for
 * them would promise a layout and then break it.
 *
 * `/office/` is one shape although the path serves three editors: `CollabDocRoute`
 * picks text, sheet or presentation by `document_subtype`, which is not in the
 * URL. What is certain either way is a body beneath the bar, so that is all the
 * skeleton claims.
 */
export type EmbeddedSurfaceShape = 'board' | 'office' | 'canvas';

/**
 * Prefix → shape and the title the bar shows until the page reports its own
 * (callers usually pass one). Keyed by the same strings as
 * `SELF_CHROMED_PATH_PREFIXES`; `hostChrome.vitest.ts` fails if a prefix is
 * added there without an entry here, which is the way a new surface would
 * otherwise silently fall back to a spinner over an empty screen.
 */
const SURFACES: Record<string, { shape: EmbeddedSurfaceShape; title: string }> = {
  '/boards/': { shape: 'board', title: 'Board' },
  '/office/': { shape: 'office', title: 'Dokument' },
  '/studio/canvas/': { shape: 'canvas', title: 'Sharepic' },
  '/studio/vorlage/': { shape: 'canvas', title: 'Sharepic' },
  '/studio/sharepic/neu': { shape: 'canvas', title: 'Design' },
  '/studio/druck/': { shape: 'canvas', title: 'Vorlage' },
  // A bar and a body: the preview with the tab bar is the body's business.
  '/sites/': { shape: 'office', title: 'Website' },
  // A stage under the bar and the tool tabs below, like the canvas editor.
  '/studio/profilbild': { shape: 'canvas', title: 'Profilbild' },
  // The same frame: a stage under the bar, the controls below.
  '/studio/sticker/neu': { shape: 'canvas', title: 'Sticker erstellen' },
};

/**
 * Which skeleton to draw for this path, or `null` for "draw none — we do not
 * know this page's layout". Takes the raw `path` param, query string and all.
 */
export function embeddedSurfaceShape(path: string): EmbeddedSurfaceShape | null {
  const prefix = selfChromedPrefix(path);
  return prefix ? (SURFACES[prefix]?.shape ?? null) : null;
}

/** The bar's title when the caller passed none and the page has not reported one. */
export function fallbackTitle(path: string): string {
  const prefix = selfChromedPrefix(path);
  return (prefix && SURFACES[prefix]?.title) || 'Web';
}
