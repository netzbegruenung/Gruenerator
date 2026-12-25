import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useEditorStore } from '../stores/editorStore';

import {
  INSERT_TARGET_LABEL,
  selectionAt,
  usePreviewHighlight,
  usePreviewInsertMark,
  usePreviewSelection,
} from './usePreviewInteractions';

function buildDoc(): Document {
  const doc = document.implementation.createHTMLDocument('frame');
  doc.body.innerHTML = `
    <header><a id="logo">Logo</a><nav><a id="menu-link" href="#ueber-mich">Über mich</a></nav></header>
    <section data-block-id="hero" data-block-type="hero"><h1><span data-field="site_title" data-inline-edit contenteditable id="name">Name</span></h1><img id="portrait" alt=""><div id="ground">&nbsp;</div></section>
    <section data-block-id="th" data-block-type="themes">
      <ul data-field="blocks.th">
        <li data-item-id="c0"><article><h3 data-field="blocks.th.items.c0.title">A</h3></article></li>
        <li data-item-id="c1"><article><p id="card-body">Text</p></article></li>
      </ul>
    </section>`;
  return doc;
}

function Harness({ doc }: { doc: Document }) {
  usePreviewSelection(doc);
  usePreviewHighlight(doc);
  return null;
}

beforeEach(() => {
  useEditorStore.setState({
    selection: null,
    elementPanel: null,
    sidebarTab: null,
    focusedField: null,
    highlightedElement: null,
    insertPreview: null,
    insertTarget: null,
    blockToolbar: true,
    canvasMenu: null,
  });
});

describe('selectionAt', () => {
  it('names the section, the field and the card under a target', () => {
    const doc = buildDoc();
    expect(selectionAt(doc.getElementById('name'))).toEqual({
      blockId: 'hero',
      itemId: null,
      path: 'site_title',
    });
    expect(selectionAt(doc.getElementById('card-body'))).toEqual({
      blockId: 'th',
      itemId: 'c1',
      path: 'blocks.th',
    });
    expect(selectionAt(doc.getElementById('logo'))).toBeNull();
  });
});

describe('header menu', () => {
  it('opens the menu settings on a click and leaves the selection alone', () => {
    const doc = buildDoc();
    render(<Harness doc={doc} />);
    act(() => doc.getElementById('menu-link')?.click());
    const { focusedField, selection } = useEditorStore.getState();
    expect(focusedField).toEqual({ panel: 'settings', path: 'nav' });
    expect(useEditorStore.getState().sidebarTab).toBe('einstellungen');
    expect(selection).toBeNull();
  });
});

describe('usePreviewSelection', () => {
  function ImageHarness({ doc }: { doc: Document }) {
    usePreviewSelection(doc, (selection) => selection.blockId === 'hero');
    return null;
  }

  it('edits a clicked text in place, without the block toolbar', () => {
    const doc = buildDoc();
    render(<ImageHarness doc={doc} />);
    act(() => doc.getElementById('name')?.click());
    expect(useEditorStore.getState()).toMatchObject({
      selection: { blockId: 'hero', path: 'site_title' },
      blockToolbar: false,
      elementPanel: null,
    });
  });

  it('opens the image menu at a clicked image, and a click elsewhere closes it', () => {
    const doc = buildDoc();
    render(<ImageHarness doc={doc} />);
    act(() => doc.getElementById('portrait')?.click());
    expect(useEditorStore.getState()).toMatchObject({
      selection: { blockId: 'hero' },
      blockToolbar: false,
      elementPanel: null,
      canvasMenu: { image: doc.getElementById('portrait'), block: false },
    });
    act(() => doc.getElementById('name')?.click());
    expect(useEditorStore.getState().canvasMenu).toBeNull();
  });

  it('takes a click on the photo filling the head as a click on its ground', () => {
    const doc = buildDoc();
    const hero = doc.querySelector('[data-block-id="hero"]')!;
    hero.setAttribute('data-ground', 'photo');
    render(<ImageHarness doc={doc} />);
    act(() => doc.getElementById('portrait')?.click());
    expect(useEditorStore.getState()).toMatchObject({
      selection: { blockId: 'hero' },
      blockToolbar: true,
      canvasMenu: null,
    });
    // The right-click still offers the photo's menu.
    act(() => {
      doc
        .getElementById('portrait')
        ?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(useEditorStore.getState().canvasMenu?.image).toBe(doc.getElementById('portrait'));
  });

  it('offers the head photo on a right-click on what lies over it', () => {
    const doc = buildDoc();
    const hero = doc.querySelector('[data-block-id="hero"]')!;
    hero.setAttribute('data-ground', 'photo');
    const photo = doc.createElement('div');
    photo.setAttribute('data-field', 'profile_image');
    photo.appendChild(doc.getElementById('portrait')!);
    hero.appendChild(photo);
    render(<ImageHarness doc={doc} />);
    act(() => {
      doc
        .getElementById('ground')
        ?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(useEditorStore.getState().canvasMenu?.image).toBe(doc.getElementById('portrait'));
  });

  it('opens the menu of what is under a right-click, but leaves the text being written alone', () => {
    const doc = buildDoc();
    render(<ImageHarness doc={doc} />);
    const rightClick = (id: string) => {
      const event = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 5,
        clientY: 6,
      });
      act(() => {
        doc.getElementById(id)?.dispatchEvent(event);
      });
      return event;
    };
    expect(rightClick('ground').defaultPrevented).toBe(true);
    expect(useEditorStore.getState().canvasMenu).toEqual({ x: 5, y: 6, image: null, block: true });
    expect(rightClick('portrait').defaultPrevented).toBe(true);
    expect(useEditorStore.getState().canvasMenu?.image).toBe(doc.getElementById('portrait'));
    // A document without a window cannot take focus; stand in for the caret in the name.
    const name = doc.getElementById('name');
    Object.defineProperty(doc, 'activeElement', { get: () => name, configurable: true });
    expect(rightClick('name').defaultPrevented).toBe(false);
  });

  it('brings the block toolbar for a click on the block ground, and keeps the caret out', () => {
    const doc = buildDoc();
    render(<ImageHarness doc={doc} />);
    act(() => doc.getElementById('name')?.click());
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    act(() => {
      doc.getElementById('ground')?.dispatchEvent(press);
      doc.getElementById('ground')?.click();
    });
    expect(press.defaultPrevented).toBe(true);
    expect(useEditorStore.getState()).toMatchObject({
      selection: { blockId: 'hero', path: null },
      blockToolbar: true,
    });
  });

  it('brings the block toolbar when the keyboard tabs into a text', () => {
    const doc = buildDoc();
    render(<ImageHarness doc={doc} />);
    act(() => {
      doc.getElementById('name')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(useEditorStore.getState().blockToolbar).toBe(true);
  });

  it('selects on click and on focus, and clears outside the sections', () => {
    const doc = buildDoc();
    render(<Harness doc={doc} />);
    act(() => doc.getElementById('card-body')?.click());
    expect(useEditorStore.getState().selection).toEqual({
      blockId: 'th',
      itemId: 'c1',
      path: 'blocks.th',
    });
    act(() => {
      doc.getElementById('name')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(useEditorStore.getState().selection?.blockId).toBe('hero');
    act(() => doc.getElementById('logo')?.click());
    expect(useEditorStore.getState().selection).toBeNull();
  });

  it('closes the panel first on Escape, then the selection', () => {
    const doc = buildDoc();
    render(<Harness doc={doc} />);
    act(() => {
      useEditorStore.getState().select({ blockId: 'hero', itemId: null, path: null });
      useEditorStore.getState().openElementPanel('details');
    });
    const escape = () =>
      act(() => {
        doc.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    escape();
    expect(useEditorStore.getState().elementPanel).toBeNull();
    expect(useEditorStore.getState().selection).not.toBeNull();
    escape();
    expect(useEditorStore.getState().selection).toBeNull();
  });

  it('keeps an open panel when the selection stays in its section, and drops it otherwise', () => {
    const { select, openElementPanel } = useEditorStore.getState();
    act(() => {
      select({ blockId: 'th', itemId: 'c0', path: null });
      openElementPanel('image');
      select({ blockId: 'th', itemId: 'c1', path: null });
    });
    expect(useEditorStore.getState().elementPanel).toBe('image');
    act(() => select({ blockId: 'hero', itemId: null, path: null }));
    expect(useEditorStore.getState().elementPanel).toBeNull();
  });
});

describe('usePreviewHighlight', () => {
  it('marks the selected section and the selected field', () => {
    const doc = buildDoc();
    render(<Harness doc={doc} />);
    act(() =>
      useEditorStore
        .getState()
        .select({ blockId: 'th', itemId: 'c0', path: 'blocks.th.items.c0.title' })
    );
    // The frame document is its own realm, so jest-dom's element matchers do not apply.
    const has = (selector: string, attribute: string) =>
      doc.querySelector(selector)?.hasAttribute(attribute);
    expect(has('[data-block-id="th"]', 'data-editor-selected')).toBe(true);
    expect(has('[data-block-id="hero"]', 'data-editor-selected')).toBe(false);
    expect(has('[data-item-id="c0"]', 'data-editor-selected')).toBe(true);
    expect(has('[data-item-id="c1"]', 'data-editor-selected')).toBe(false);
    expect(has('[data-field="blocks.th.items.c0.title"]', 'data-editor-active')).toBe(true);
  });
});

describe('focusPath', () => {
  it('opens the block form for a block field and the sidebar tab for settings or legal', () => {
    const { focusPath } = useEditorStore.getState();
    act(() => focusPath('ac', 'blocks.ac.items.t2.link'));
    expect(useEditorStore.getState()).toMatchObject({
      selection: { blockId: 'ac', itemId: 't2', path: 'blocks.ac.items.t2.link' },
      elementPanel: 'details',
      sidebarTab: null,
    });
    act(() => focusPath('legal', 'legal.name'));
    expect(useEditorStore.getState()).toMatchObject({
      sidebarTab: 'einstellungen',
      elementPanel: null,
    });
    act(() => {
      useEditorStore.getState().openSidebarTab(null);
      focusPath('settings', 'subdomain');
    });
    expect(useEditorStore.getState().sidebarTab).toBe('einstellungen');
  });
});

describe('usePreviewInsertMark', () => {
  function MarkHarness({ doc }: { doc: Document }) {
    usePreviewInsertMark(doc);
    return null;
  }
  const markOf = (doc: Document, id: string) =>
    doc.querySelector(`[data-block-id="${id}"]`)?.getAttribute('data-editor-insert-after') ?? null;

  it('keeps the mark of a place picked with „+“ and lets a pointed-at card relabel it', () => {
    const doc = buildDoc();
    // jsdom does not scroll.
    for (const element of doc.querySelectorAll('section')) element.scrollIntoView = () => {};
    render(<MarkHarness doc={doc} />);
    act(() => useEditorStore.getState().insertAfter('hero'));
    expect(markOf(doc, 'hero')).toBe(INSERT_TARGET_LABEL);
    act(() =>
      useEditorStore
        .getState()
        .setInsertPreview({ afterBlockId: 'hero', label: 'Zitat kommt hier hin' })
    );
    expect(markOf(doc, 'hero')).toBe('Zitat kommt hier hin');
    act(() => useEditorStore.getState().setInsertPreview(null));
    expect(markOf(doc, 'hero')).toBe(INSERT_TARGET_LABEL);
    act(() => useEditorStore.getState().openSidebarTab(null));
    expect(markOf(doc, 'hero')).toBeNull();
  });
});
