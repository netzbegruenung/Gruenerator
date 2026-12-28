import { type SiteBlock, type SiteDraft } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { blocksOf } from '../../draft/testDoc';
import { useEditorStore, type EditorSelection } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { CanvasToolbar } from './CanvasToolbar';

const ANCHOR = { top: 200, left: 40, width: 300, height: 120 };
const EMPTY = { type: 'doc' as const, content: [] };
const cards = ['Eins', 'Zwei', 'Drei'].map((title, i) => ({
  id: `t${i}`,
  title,
  imageUrl: '',
  content: EMPTY,
}));
const BLOCKS: SiteBlock[] = [
  { id: 'hero', type: 'hero' },
  { id: 'about', type: 'about', title: 'Wer ich bin', content: EMPTY },
  { id: 'th', type: 'themes', items: cards },
  { id: 'co', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
];

// Like the editor, the toolbar follows the selection in the store.
function Harness() {
  const selection = useEditorStore((s) => s.selection);
  return selection ? (
    <CanvasToolbar selection={selection} anchor={ANCHOR} canvasWidth={1200} canvasHeight={800} />
  ) : null;
}

function renderToolbar(selection: EditorSelection, blocks: SiteBlock[] = BLOCKS) {
  useEditorStore.setState({ selection, elementPanel: null });
  return renderWithDraft(<Harness />, { blocks });
}

const order = (draft: SiteDraft) => blocksOf(draft).map((block) => block.id);
const cardTitles = (draft: SiteDraft) => {
  const block = blocksOf(draft).find((b) => b.id === 'th');
  return block?.type === 'themes' ? block.items.map((item) => item.title) : [];
};
const select = (blockId: string, itemId: string | null = null) => ({ blockId, itemId, path: null });

beforeEach(() => {
  useEditorStore.setState({
    selection: null,
    elementPanel: null,
    sidebarTab: null,
    insertTarget: null,
  });
});

describe('CanvasToolbar', () => {
  it('stays below the top bar that lies over the canvas', () => {
    renderToolbar(select('co'));
    expect(screen.getByRole('toolbar', { name: 'Werkzeuge: Kontakt' }).style.top).toContain(
      'var(--editor-topbar-height'
    );
  });

  it('leaves inserting to the canvas „+“, closing to a click beside the block, the name to the label', () => {
    renderToolbar(select('co'));
    const toolbar = screen.getByRole('toolbar', { name: 'Werkzeuge: Kontakt' });
    expect(screen.queryByRole('button', { name: 'Baustein darunter einfügen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Auswahl aufheben' })).toBeNull();
    expect(toolbar).not.toHaveTextContent('Kontakt');
  });

  it('offers image, details and the block tools for a plain block', async () => {
    const { user } = renderToolbar(select('co'));
    expect(screen.getByRole('toolbar', { name: 'Werkzeuge: Kontakt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bild ändern' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kontakt bearbeiten' })).toBeInTheDocument();
    // One contact block per page.
    expect(screen.getByRole('button', { name: 'Kontakt duplizieren' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Kontakt' }));
    expect(screen.getByRole('menuitem', { name: 'Ausblenden' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Löschen' })).toBeInTheDocument();
  });

  it('offers no block tools on the profile', () => {
    renderToolbar({ blockId: 'hero', itemId: null, path: 'site_title' });
    for (const name of [/^Mehr zu/, /duplizieren/, /nach oben/, /nach unten/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('moves a block, but never above the profile', async () => {
    const { user, ydoc } = renderToolbar(select('about'));
    expect(screen.getByRole('button', { name: 'Über mich nach oben' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Über mich nach unten' }));
    expect(order(decodeSiteDraft(ydoc))).toEqual(['hero', 'th', 'about', 'co']);
  });

  it('duplicates a theme block right after it and selects the copy', async () => {
    const { user, ydoc } = renderToolbar(select('th'));
    await user.click(screen.getByRole('button', { name: 'Themen duplizieren' }));
    const draft = decodeSiteDraft(ydoc);
    const copy = blocksOf(draft)[3];
    expect(copy?.type).toBe('themes');
    expect(useEditorStore.getState().selection?.blockId).toBe(copy?.id);
  });

  it('hides and shows a block and keeps it selected', async () => {
    const { user, ydoc } = renderToolbar(select('about'));
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Über mich' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ausblenden' }));
    expect(blocksOf(decodeSiteDraft(ydoc))[1]).toMatchObject({ hidden: true });
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Über mich' }));
    await user.click(screen.getByRole('menuitem', { name: 'Einblenden' }));
    expect(blocksOf(decodeSiteDraft(ydoc))[1]).not.toHaveProperty('hidden');
    expect(useEditorStore.getState().selection?.blockId).toBe('about');
  });

  it('deletes a block and clears the selection', async () => {
    const { user, ydoc } = renderToolbar(select('about'));
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Über mich' }));
    await user.click(screen.getByRole('menuitem', { name: 'Löschen' }));
    expect(order(decodeSiteDraft(ydoc))).toEqual(['hero', 'th', 'co']);
    expect(useEditorStore.getState().selection).toBeNull();
  });

  it('moves, removes and adds cards and follows them with the selection', async () => {
    const { user, ydoc } = renderToolbar(select('th', 't0'));
    expect(screen.getByRole('toolbar', { name: 'Werkzeuge: Thema 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thema nach links' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Thema nach rechts' }));
    expect(cardTitles(decodeSiteDraft(ydoc))).toEqual(['Zwei', 'Eins', 'Drei']);
    expect(useEditorStore.getState().selection?.itemId).toBe('t0');

    await user.click(screen.getByRole('button', { name: 'Thema entfernen' }));
    expect(cardTitles(decodeSiteDraft(ydoc))).toEqual(['Zwei', 'Drei']);

    await user.click(screen.getByRole('button', { name: 'Thema hinzufügen' }));
    const draft = decodeSiteDraft(ydoc);
    expect(cardTitles(draft)).toHaveLength(3);
    const themes = blocksOf(draft).find((b) => b.id === 'th');
    expect(useEditorStore.getState().selection?.itemId).toBe(
      themes?.type === 'themes' ? themes.items[2]?.id : 'missing'
    );
  });

  it('offers card tools on the new list blocks, up and down for a vertical list', async () => {
    const faqBlock: SiteBlock = {
      id: 'fq',
      type: 'faq',
      title: 'Fragen',
      items: ['Wann?', 'Wo?'].map((title, i) => ({ id: `f${i}`, title, content: EMPTY })),
    };
    const { user, ydoc } = renderToolbar(select('fq', 'f0'), [BLOCKS[0]!, faqBlock]);
    expect(screen.getByRole('toolbar', { name: 'Werkzeuge: Frage 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Frage nach oben' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Frage nach unten' }));
    const faq = blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === 'fq');
    expect(faq?.type === 'faq' && faq.items.map((item) => item.title)).toEqual(['Wo?', 'Wann?']);
    expect(screen.getByRole('button', { name: 'Frage hinzufügen' })).toBeEnabled();
  });

  it('opens and closes the details panel', async () => {
    const { user } = renderToolbar(select('hero'));
    const details = screen.getByRole('button', { name: 'Kopfbereich bearbeiten' });
    await user.click(details);
    expect(useEditorStore.getState().elementPanel).toBe('details');
    await user.click(details);
    expect(useEditorStore.getState().elementPanel).toBeNull();
  });

  it('switches the look of the head from the toolbar', async () => {
    const { user, ydoc } = renderToolbar(select('hero'));
    await user.click(screen.getByRole('button', { name: 'Aussehen' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Vollbild' }));
    const head = blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === 'hero');
    expect(head).toMatchObject({ layout: 'vollbild' });
  });
});
