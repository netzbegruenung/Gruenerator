import { create } from 'zustand';

import { type SidebarTabId } from '../editor/sidebar/tabs';

/** A block's form (by block id), or the settings, Impressum and page settings outside the blocks. */
export type EditorPanel = 'settings' | 'legal' | 'page' | (string & {});

export interface FocusedField {
  panel: EditorPanel;
  path: string;
}

/** What the person clicked on the page: a block, and inside it a field and/or a card. */
export interface EditorSelection {
  blockId: string;
  /** Id of the theme card or action tile under the click. */
  itemId: string | null;
  /** `data-field` path under the click, null on the block background. */
  path: string | null;
}

/**
 * A menu at the pointer on the canvas. `x`/`y` are in the preview frame's viewport. `image` is
 * the picture under the pointer, if the selection has one to edit; `block` adds the block's own
 * commands (a right-click), where a plain click on an image offers only the image's.
 */
export interface CanvasMenu {
  x: number;
  y: number;
  image: Element | null;
  block: boolean;
  /** A right-click on the site's header: no block is selected, the menu offers its settings. */
  header?: true;
}

/** The site name's menu (pages, blog, languages) and the layers over the preview. */
export type DockMenu = 'pages' | 'order';

/** The sidebar panel for the selection: the block's form or its image. */
export type ElementPanel = 'details' | 'image';

/** Where a block from the picker would land: right after `afterBlockId`, shown on the canvas. */
export interface InsertPreview {
  afterBlockId: string;
  label: string;
}

/** Where the next block from the picker goes: right after `afterBlockId`, chosen on the canvas. */
export interface InsertTarget {
  afterBlockId: string;
}

interface EditorState {
  /** The page shown on the canvas and listed in the outline; null is the home page. */
  pageId: string | null;
  selection: EditorSelection | null;
  /** The panel shown for the selection; null shows only the toolbar. */
  elementPanel: ElementPanel | null;
  /** The rail tab open in the sidebar. Never open together with `elementPanel`: one panel. */
  sidebarTab: SidebarTabId | null;
  /** Which of the two is open; null when none is. */
  dockMenu: DockMenu | null;
  /** The preview is scrolled down (`useScrollCollapse`): bars over it make themselves small. */
  previewScrolled: boolean;
  /** A field to focus once its form is mounted (publish issues jump there). */
  focusedField: FocusedField | null;
  highlightedElement: FocusedField | null;
  /** The picker card under the pointer or focus; null when none is. */
  insertPreview: InsertPreview | null;
  /** The place picked with „+“ on the canvas; null adds after the selection (else at the end). */
  insertTarget: InsertTarget | null;
  /**
   * Whether the block toolbar shows for the selection. Off while a click edits a text or an
   * image in place: the block's tools are for a click on the block itself.
   */
  blockToolbar: boolean;
  /** The menu a click on an image or a right-click opened at the pointer; null while none is. */
  canvasMenu: CanvasMenu | null;
  /** The open subview of the settings („Menü“, „Farben“ …): it titles the panel; null on the list. */
  settingsTitle: string | null;

  /** Shows another page: the selection and its panel belong to the old one and are dropped. */
  setPage: (pageId: string | null) => void;
  /** Shows the page a selected block lives on, keeping the selection. */
  followPage: (pageId: string | null) => void;
  select: (
    selection: EditorSelection | null,
    options?: { blockToolbar?: boolean; canvasMenu?: CanvasMenu }
  ) => void;
  closeCanvasMenu: () => void;
  openElementPanel: (panel: ElementPanel | null) => void;
  openSidebarTab: (tab: SidebarTabId | null) => void;
  openDockMenu: (menu: DockMenu | null) => void;
  setPreviewScrolled: (scrolled: boolean) => void;
  /** Opens the form that holds `path` and focuses the field there. */
  focusPath: (panel: EditorPanel, path: string) => void;
  /** As `focusPath`, for a form: its settings hold the fields of its blocks as well. */
  focusInSettings: (path: string) => void;
  setHighlightedElement: (element: FocusedField | null) => void;
  clearFocus: () => void;
  setInsertPreview: (preview: InsertPreview | null) => void;
  /** Picks the place after `afterBlockId` and opens the block picker for it. */
  insertAfter: (afterBlockId: string) => void;
  setSettingsTitle: (title: string | null) => void;
}

const ITEM_ID = /^blocks\.[^.]+\.items\.([^.]+)\./;
const BLOCK_ID = /^blocks\.([^.]+)(?:\.|$)/;
const PAGE_PATH = /^pages\.([^.]+)(?:\.|$)/;
export const pageIdOf = (path: string): string | null => PAGE_PATH.exec(path)?.[1] ?? null;
const itemIdOf = (path: string): string | null => ITEM_ID.exec(path)?.[1] ?? null;

const sameSelection = (a: EditorSelection | null, b: EditorSelection | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.blockId === b.blockId &&
    a.path === b.path &&
    a.itemId === b.itemId);

export const useEditorStore = create<EditorState>((set) => ({
  pageId: null,
  selection: null,
  elementPanel: null,
  sidebarTab: null,
  dockMenu: null,
  previewScrolled: false,
  focusedField: null,
  highlightedElement: null,
  insertPreview: null,
  insertTarget: null,
  blockToolbar: true,
  canvasMenu: null,
  settingsTitle: null,

  setPage: (pageId) =>
    set((state) =>
      state.pageId === pageId
        ? state
        : { pageId, selection: null, elementPanel: null, insertPreview: null, insertTarget: null }
    ),

  followPage: (pageId) => set((state) => (state.pageId === pageId ? state : { pageId })),

  select: (selection, options) =>
    set((state) => {
      const blockToolbar = options?.blockToolbar ?? true;
      const canvasMenu = options?.canvasMenu ?? null;
      if (sameSelection(state.selection, selection)) {
        return state.blockToolbar === blockToolbar && state.canvasMenu === canvasMenu
          ? state
          : { blockToolbar, canvasMenu };
      }
      // A panel belongs to the block it was opened for.
      const keepPanel = selection !== null && state.selection?.blockId === selection.blockId;
      return {
        selection,
        blockToolbar,
        canvasMenu,
        elementPanel: keepPanel ? state.elementPanel : null,
      };
    }),

  closeCanvasMenu: () => set((state) => (state.canvasMenu ? { canvasMenu: null } : state)),

  openElementPanel: (elementPanel) =>
    set((state) => ({
      elementPanel,
      canvasMenu: elementPanel === null ? state.canvasMenu : null,
      sidebarTab: elementPanel === null ? state.sidebarTab : null,
      insertTarget: elementPanel === null ? state.insertTarget : null,
    })),

  openSidebarTab: (sidebarTab) =>
    set((state) => ({
      sidebarTab,
      elementPanel: sidebarTab === null ? state.elementPanel : null,
      // The picked place belongs to the picker; closing it or switching tabs lets it go.
      insertTarget: sidebarTab === 'bausteine' ? state.insertTarget : null,
    })),

  openDockMenu: (dockMenu) => set({ dockMenu }),
  setPreviewScrolled: (previewScrolled) => set({ previewScrolled }),

  focusPath: (panel, path) =>
    set(
      panel === 'page'
        ? {
            pageId: pageIdOf(path),
            selection: null,
            elementPanel: null,
            sidebarTab: null,
            dockMenu: 'pages',
            focusedField: { panel, path },
            insertTarget: null,
            highlightedElement: { panel, path },
          }
        : panel === 'settings' || panel === 'legal'
          ? {
              sidebarTab: 'einstellungen',
              elementPanel: null,
              focusedField: { panel, path },
              insertTarget: null,
              highlightedElement: { panel, path },
            }
          : {
              selection: { blockId: panel, itemId: itemIdOf(path), path },
              blockToolbar: true,
              elementPanel: 'details',
              sidebarTab: null,
              focusedField: { panel, path },
              insertTarget: null,
              highlightedElement: { panel, path },
            }
    ),

  focusInSettings: (path) => {
    const field = { panel: BLOCK_ID.exec(path)?.[1] ?? 'settings', path };
    set({
      sidebarTab: 'einstellungen',
      elementPanel: null,
      selection: null,
      insertTarget: null,
      focusedField: field,
      highlightedElement: field,
    });
  },

  setHighlightedElement: (element) => set({ highlightedElement: element }),

  clearFocus: () => set({ focusedField: null, highlightedElement: null }),

  setInsertPreview: (insertPreview) => set({ insertPreview }),

  setSettingsTitle: (settingsTitle) => set({ settingsTitle }),

  insertAfter: (afterBlockId) =>
    set({ insertTarget: { afterBlockId }, sidebarTab: 'bausteine', elementPanel: null }),
}));
