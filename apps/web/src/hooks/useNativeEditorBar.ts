import {
  type EditorMenuAction,
  type EditorPrimaryAction,
  HOST_CAPABILITY_EDITOR_CHROME,
  HOST_CAPABILITY_EDITOR_DICTATION,
  HOST_CAPABILITY_EDITOR_PRIMARY_ACTION,
  HOST_CAPABILITY_PAGE_CHROME,
  HOST_CAPABILITY_PAGE_SEARCH,
  hostSupports,
  parseHostControlMessage,
  postToNativeHost,
} from '@gruenerator/shared';
import { useEffect, useRef } from 'react';

import { isEmbedded } from '../utils/platform';

/**
 * True when the mobile app draws the editor's top bar natively, so the page
 * must not draw its own. Fixed for the page's lifetime: the host injects its
 * capabilities before the page loads.
 */
export function hasNativeEditorBar(): boolean {
  return isEmbedded() && hostSupports(HOST_CAPABILITY_EDITOR_CHROME);
}

/**
 * True when the app hides its bar for a page that draws its own header (see
 * `HOST_CAPABILITY_PAGE_CHROME`). Older binaries only know the native bar.
 */
export function hostHidesBarForPageChrome(): boolean {
  return isEmbedded() && hostSupports(HOST_CAPABILITY_PAGE_CHROME);
}

/**
 * True when the host's bar also draws a labelled primary action. A page whose own bar carries
 * one (Sites: publish) hides that bar only then; see `HOST_CAPABILITY_EDITOR_PRIMARY_ACTION`.
 */
export function hasNativeEditorPrimaryAction(): boolean {
  return hasNativeEditorBar() && hostSupports(HOST_CAPABILITY_EDITOR_PRIMARY_ACTION);
}

/** True when the host's bar also searches the page; see `HOST_CAPABILITY_PAGE_SEARCH`. */
export function hasNativeSearch(): boolean {
  return hasNativeEditorBar() && hostSupports(HOST_CAPABILITY_PAGE_SEARCH);
}

/** An entry of the host's "…" menu, with what it does in the page. */
export interface NativeEditorBarAction extends EditorMenuAction {
  run: () => void;
}

export interface NativeEditorBarOptions {
  /** `null` while the document is still loading: nothing is reported yet. */
  title: string | null;
  /** False for a viewer: no rename, no undo/redo. */
  canEdit: boolean;
  onRename: (title: string) => void;
  /** Left out where the page has no undo/redo at all; the host then shows no buttons. */
  history?: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  /** Left out where there is nothing to share; the host disables its button. */
  onShare?: () => void;
  /** Everything else the page's own bar offers, in menu order. */
  actions?: readonly NativeEditorBarAction[];
  /** Inserts dictated text at the cursor; left out where the page takes none. Needs `canEdit`. */
  onInsertText?: (text: string) => void;
  /** What stands in the host's search field (only sent where `hasNativeSearch`). */
  onSearch?: (term: string) => void;
  /** The labelled button (only sent where `hasNativeEditorPrimaryAction`). */
  primaryAction?: EditorPrimaryAction & { run: () => void };
  /**
   * The page has a header that works on a phone (Docs, Boards): where the host
   * can hide its bar, it does, and the page shows that header instead, the
   * same as in a browser. Older hosts still get the native bar.
   *
   * `'loading'` while the page shows a placeholder (the host covers it with its own), false when
   * it shows no header after all, e.g. an error: the native bar is then the way out.
   */
  ownChrome?: boolean | 'loading';
}

/**
 * The page's half of the app's native editor bar, for every editor that the
 * app opens in its WebView: reports title, undo/redo and the menu to the host,
 * and runs the host's buttons. Returns whether the host draws the bar — the
 * page hides its own bar exactly then.
 *
 * One hook for all editors so the bridge is spoken in one place; an editor only
 * says what it has.
 */
export function useNativeEditorBar(options: NativeEditorBarOptions): boolean {
  const pageChrome = Boolean(options.ownChrome) && hostHidesBarForPageChrome();
  const pageLoading = options.ownChrome === 'loading';
  const enabled = !pageChrome && hasNativeEditorBar();

  useEffect(() => {
    if (!pageChrome) return;
    postToNativeHost({ type: 'PAGE_CHROME', active: true, ...(pageLoading && { loading: true }) });
  }, [pageChrome, pageLoading]);
  // Apart from the report above: going from loading to loaded must not flash the native bar.
  useEffect(() => {
    if (!pageChrome) return;
    return () => postToNativeHost({ type: 'PAGE_CHROME', active: false });
  }, [pageChrome]);
  const { title, canEdit, history, onShare, onInsertText, actions = [], primaryAction } = options;

  // The callbacks change identity on every render of most editors; the
  // listener reads the latest ones instead of re-subscribing each time.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const canUndo = canEdit && (history?.canUndo ?? false);
  const canRedo = canEdit && (history?.canRedo ?? false);
  const hasHistory = history !== undefined;
  const canShare = onShare !== undefined;
  const canDictate =
    canEdit && onInsertText !== undefined && hostSupports(HOST_CAPABILITY_EDITOR_DICTATION);
  const canSearch = options.onSearch !== undefined && hasNativeSearch();
  // Only what the host shows; the `run` closures would make it differ every render.
  const menuKey = JSON.stringify(
    actions.map(({ id, label, destructive, checked }) => ({ id, label, destructive, checked }))
  );
  const primaryKey = primaryAction
    ? JSON.stringify({
        id: primaryAction.id,
        label: primaryAction.label,
        disabled: primaryAction.disabled === true,
      })
    : null;

  useEffect(() => {
    if (!enabled || title === null) return;
    postToNativeHost({
      type: 'EDITOR_STATE',
      title,
      canEdit,
      canUndo,
      canRedo,
      history: hasHistory,
      canShare,
      ...(canDictate && { canDictate }),
      ...(canSearch && { canSearch }),
      actions: JSON.parse(menuKey) as EditorMenuAction[],
      ...(primaryKey !== null && {
        primaryAction: JSON.parse(primaryKey) as EditorPrimaryAction,
      }),
    });
  }, [
    enabled,
    title,
    canEdit,
    canUndo,
    canRedo,
    hasHistory,
    canShare,
    canDictate,
    canSearch,
    menuKey,
    primaryKey,
  ]);

  useEffect(() => {
    if (!enabled) return;
    const handleMessage = (event: MessageEvent) => {
      const message = parseHostControlMessage(event.data);
      const current = latest.current;
      if (message?.type === 'EDITOR_COMMAND') {
        if (message.command === 'share') current.onShare?.();
        else if (!current.canEdit) return;
        else if (message.command === 'undo') current.history?.undo();
        else current.history?.redo();
      } else if (message?.type === 'EDITOR_RENAME' && current.canEdit) {
        current.onRename(message.title);
      } else if (message?.type === 'EDITOR_INSERT_TEXT') {
        if (current.canEdit) current.onInsertText?.(message.text);
      } else if (message?.type === 'PAGE_SEARCH') {
        current.onSearch?.(message.term);
      } else if (message?.type === 'EDITOR_ACTION') {
        if (current.primaryAction?.id === message.id) {
          if (!current.primaryAction.disabled) current.primaryAction.run();
        } else current.actions?.find((action) => action.id === message.id)?.run();
      }
    };
    // react-native-webview delivers to `document` on Android, `window` on iOS.
    window.addEventListener('message', handleMessage);
    document.addEventListener('message', handleMessage as EventListener);
    return () => {
      window.removeEventListener('message', handleMessage);
      document.removeEventListener('message', handleMessage as EventListener);
    };
  }, [enabled]);

  return enabled;
}
