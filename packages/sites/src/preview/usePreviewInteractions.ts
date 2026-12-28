import { useEffect } from 'react';

import { useEditorStore, type EditorSelection } from '../stores/editorStore';

/** The selection a click or focus on `target` inside the page stands for; null outside blocks. */
export function selectionAt(target: Element | null): EditorSelection | null {
  const block = target?.closest?.('[data-block-id]');
  const blockId = block?.getAttribute('data-block-id') ?? null;
  if (!block || !blockId) return null;
  const path = target?.closest?.('[data-field]')?.getAttribute('data-field') ?? null;
  const item = target?.closest?.('[data-item-id]');
  // A card belongs to this block only if it sits inside it.
  const itemId = item && block.contains(item) ? item.getAttribute('data-item-id') : null;
  return { blockId, itemId, path };
}

/**
 * The photo that fills the head (Vollbild, Karte) is its ground, not a picture in it: a click on
 * it selects the block like a click on any ground would. Its menu opens on a right-click.
 */
function isHeadPhoto(image: Element): boolean {
  return image.closest('[data-block-type="hero"][data-ground="photo"]') !== null;
}

/** How long after a pointer press a focus still counts as that press (focus comes first). */
const POINTER_FOCUS_MS = 800;

/**
 * Clicking or tabbing into the page selects what is under it; the toolbar follows the selection.
 * Inline fields keep their own focus and caret, so nothing here prevents the default.
 *
 * A click edits what it lands on: a text field takes the caret without the block toolbar, an
 * image (when `hasImage` says the selection has one) opens its menu at the pointer. A click on the block
 * itself, around its texts and images, brings the block toolbar; so does the photo that fills the
 * head, which is the block's ground. Tabbing in always brings it:
 * the keyboard reaches the block's tools through it.
 */
export function usePreviewSelection(
  doc: Document | null,
  hasImage?: (selection: EditorSelection) => boolean
): void {
  useEffect(() => {
    if (!doc) return;
    let pressedAt = -Infinity;
    const press = (event: Event) => {
      pressedAt = event.timeStamp;
      // A press in the frame reaches no outside-click check of this window.
      const { dockMenu, openDockMenu } = useEditorStore.getState();
      if (dockMenu === 'pages') openDockMenu(null);
    };
    // A press on a block's own ground selects the block. Chrome would put the caret into the
    // nearest editable text instead, starting an edit nobody asked for.
    const keepCaretOut = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('[data-block-id]')) return;
      if (
        target.closest(
          '[data-inline-edit], [contenteditable], input, textarea, select, button, a, label'
        )
      )
        return;
      event.preventDefault();
      (doc.activeElement as HTMLElement | null)?.blur?.();
    };
    const select = (event: Event) => {
      // A link to another page switches the page; it selects nothing on this one.
      const target = event.target as Element | null;
      // The „+“ under a block picks a place for a new one; it selects nothing.
      if (target?.closest?.('[data-editor-plus]')) {
        useEditorStore.getState().closeCanvasMenu();
        return;
      }
      // The header menu is no block: a click on it opens its settings („Menü“). A link to
      // another page still switches the page on top of that.
      if (event.type === 'click' && target?.closest?.('header nav')) {
        if (!target.closest('a[data-site-page]')) event.preventDefault();
        useEditorStore.getState().focusPath('settings', 'nav');
        return;
      }
      if (target?.closest?.('a[data-site-page]') && !target.closest('[data-inline-edit]')) return;
      const state = useEditorStore.getState();
      const selection = selectionAt(target);
      const byPointer = event.type === 'click' || event.timeStamp - pressedAt < POINTER_FOCUS_MS;
      if (!selection || !byPointer) {
        state.select(selection);
        return;
      }
      const image = target?.closest?.('img');
      if (image && !isHeadPhoto(image) && hasImage?.(selection)) {
        // Focus comes before the click; the menu opens with the click, where the pointer is.
        // (No `instanceof MouseEvent`: the event comes from the frame's window, not this one.)
        if (event.type === 'click') {
          const { clientX, clientY } = event as MouseEvent;
          state.select(selection, {
            blockToolbar: false,
            canvasMenu: { x: clientX, y: clientY, image, block: false },
          });
        } else {
          state.select(selection, { blockToolbar: false });
        }
        return;
      }
      const inText = selection.path !== null && target?.closest?.('[data-inline-edit]') != null;
      state.select(selection, { blockToolbar: !inText });
    };
    // A right-click opens the menu of what is under it, at the pointer. Inside the text being
    // written the browser's own menu stays: spelling suggestions, copy and paste.
    const openMenu = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const writing = target?.closest?.('[data-inline-edit]');
      if (writing && writing.contains(doc.activeElement)) return;
      // The header is no block: its menu offers the menu's settings.
      if (target?.closest?.('header')?.querySelector('nav')) {
        event.preventDefault();
        useEditorStore.getState().select(null, {
          blockToolbar: false,
          canvasMenu: {
            x: event.clientX,
            y: event.clientY,
            image: null,
            block: false,
            header: true,
          },
        });
        return;
      }
      const selection = selectionAt(target);
      if (!selection) return;
      event.preventDefault();
      // On the head photo the darkening lies over the photo: the menu still offers the photo.
      const head = target?.closest?.('[data-block-type="hero"][data-ground="photo"]');
      const image =
        target?.closest?.('img') ?? head?.querySelector('[data-field="profile_image"] img') ?? null;
      useEditorStore.getState().select(selection, {
        blockToolbar: false,
        canvasMenu: {
          x: event.clientX,
          y: event.clientY,
          image: image && hasImage?.(selection) ? image : null,
          block: true,
        },
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const state = useEditorStore.getState();
      if (state.canvasMenu) state.closeCanvasMenu();
      else if (state.elementPanel) state.openElementPanel(null);
      else state.select(null);
    };
    doc.addEventListener('pointerdown', press, true);
    doc.addEventListener('mousedown', keepCaretOut);
    doc.addEventListener('click', select);
    doc.addEventListener('focusin', select);
    doc.addEventListener('contextmenu', openMenu);
    doc.addEventListener('keydown', onKeyDown);
    return () => {
      doc.removeEventListener('pointerdown', press, true);
      doc.removeEventListener('mousedown', keepCaretOut);
      doc.removeEventListener('click', select);
      doc.removeEventListener('focusin', select);
      doc.removeEventListener('contextmenu', openMenu);
      doc.removeEventListener('keydown', onKeyDown);
    };
  }, [doc, hasImage]);
}

/** Outlines the selected block and card, and the highlighted field inside the page. */
export function usePreviewHighlight(doc: Document | null): void {
  const blockId = useEditorStore((s) => s.selection?.blockId ?? null);
  const itemId = useEditorStore((s) => s.selection?.itemId ?? null);
  const path = useEditorStore((s) => s.highlightedElement?.path ?? s.selection?.path ?? null);
  useEffect(() => {
    if (!doc) return;
    const apply = () => {
      for (const element of doc.querySelectorAll('[data-block-id]')) {
        element.toggleAttribute(
          'data-editor-selected',
          element.getAttribute('data-block-id') === blockId
        );
      }
      for (const element of doc.querySelectorAll('[data-block-id] [data-item-id]')) {
        element.toggleAttribute(
          'data-editor-selected',
          itemId !== null &&
            element.closest('[data-block-id]')?.getAttribute('data-block-id') === blockId &&
            element.getAttribute('data-item-id') === itemId
        );
      }
      for (const element of doc.querySelectorAll('[data-field]')) {
        element.toggleAttribute(
          'data-editor-active',
          path !== null && element.getAttribute('data-field') === path
        );
      }
    };
    apply();
    // Blocks and fields re-render with every draft change; keep the marks on the new nodes.
    const observer = new MutationObserver(apply);
    observer.observe(doc.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [doc, blockId, itemId, path]);
}

/** The label of the mark while a place is picked on the canvas and no picker card is pointed at. */
export const INSERT_TARGET_LABEL = 'Neuer Baustein kommt hier hin';

/**
 * Marks the block a new one from the picker would follow, so the canvas shows where it lands,
 * and scrolls it into view. The mark is a `data-editor-insert-after` label (EDITOR_FRAME_CSS).
 * A place picked with „+“ keeps its mark until the picker closes; a card under the pointer
 * relabels it.
 */
export function usePreviewInsertMark(doc: Document | null): void {
  const hovered = useEditorStore((s) => s.insertPreview);
  const targetId = useEditorStore((s) => s.insertTarget?.afterBlockId ?? null);
  const afterBlockId = hovered?.afterBlockId ?? targetId;
  const label = hovered?.label ?? INSERT_TARGET_LABEL;
  useEffect(() => {
    if (!doc || !afterBlockId) return;
    const selector = `[data-block-id="${CSS.escape(afterBlockId)}"]`;
    const block = doc.querySelector(selector);
    if (!block) return;
    block.setAttribute('data-editor-insert-after', label);
    const reduce = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // The place itself, not the block over it: nothing moves while its „+“ is in view (the picker
    // hangs on it), and on a phone it comes out from under the sheet.
    const place = doc.querySelector(`[data-editor-plus="${CSS.escape(afterBlockId)}"]`) ?? block;
    place.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    return () => block.removeAttribute('data-editor-insert-after');
  }, [doc, afterBlockId, label]);
}
