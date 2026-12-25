import {
  SITE_BLOCKS_MAX,
  SITE_PAGES_MAX,
  defaultSiteBlock,
  type SiteBlock,
  type SitePage,
} from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const chatbots = vi.hoisted(() => ({ available: false }));
vi.mock('../../hooks/useChatbots', () => ({ useChatbots: () => chatbots }));

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';
import { useCurrentPage } from '../useCurrentPage';

import { BlocksPanel } from './BlocksPanel';
import { BlockOutline, PagesMenu } from './PagePanel';

/** The page bar's two menus side by side: the pages (with the shown page's settings) and the order. */
function PagePanel({
  selectedBlockId,
  onSelectBlock,
}: {
  selectedBlockId: string | null;
  onSelectBlock: (blockId: string) => void;
}) {
  const page = useCurrentPage();
  return (
    <>
      <PagesMenu handle="vorschau" postsLive={0} onOpenBlog={null} />
      <BlockOutline page={page} selectedBlockId={selectedBlockId} onSelectBlock={onSelectBlock} />
    </>
  );
}

const types = (ydoc: Parameters<typeof decodeSiteDraft>[0]) =>
  blocksOf(decodeSiteDraft(ydoc)).map((b) => b.type);

let n = 0;
const newId = () => `b${++n}`;

describe('PagePanel', () => {
  it('lists the blocks in page order and gives the hero no controls', () => {
    renderWithDraft(<PagePanel selectedBlockId={null} onSelectBlock={() => {}} />);
    const items = within(screen.getByRole('list', { name: 'Bausteine der Seite' })).getAllByRole(
      'listitem'
    );
    expect(items.map((li) => li.querySelector('[data-block-row]')?.textContent)).toEqual([
      'Kopfbereich',
      'Über mich',
      'Hero-Bild',
      'Themen',
      'Aktionen',
      'InstagramAusgeblendet',
      'Kontakt',
    ]);
    // The profile stays on top: no grip, no actions.
    expect(screen.queryByRole('button', { name: 'Mehr zu: Kopfbereich' })).toBeNull();
    expect(screen.getByText('immer oben')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Kopfbereich verschieben/ })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Über mich verschieben, Position 2 von 7' })
    ).toBeInTheDocument();
  });

  it('keeps „Nach oben“ off right under the profile', async () => {
    const { user } = renderWithDraft(<PagePanel selectedBlockId={null} onSelectBlock={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Über mich' }));
    expect(screen.getByRole('menuitem', { name: 'Nach oben' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });

  it('moves, hides and duplicates through the draft operations', async () => {
    const onSelect = vi.fn();
    const { user, ydoc } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={onSelect} />
    );
    const before = types(ydoc);

    const more = async (label: string, item: string) => {
      await user.click(screen.getByRole('button', { name: `Mehr zu: ${label}` }));
      await user.click(screen.getByRole('menuitem', { name: item }));
    };

    await more('Über mich', 'Nach unten');
    expect(types(ydoc).slice(0, 3)).toEqual([before[0], before[2], before[1]]);

    await user.click(screen.getByRole('button', { name: 'Ausblenden: Themen' }));
    expect(blocksOf(decodeSiteDraft(ydoc)).find((b) => b.type === 'themes')?.hidden).toBe(true);
    expect(screen.getByRole('button', { name: 'Einblenden: Themen' })).toBeInTheDocument();

    await more('Themen', 'Duplizieren');
    expect(types(ydoc).filter((t) => t === 'themes')).toHaveLength(2);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Mehr zu: Themen 2' })).toBeInTheDocument();
    // Contact exists once per page: no second one.
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Kontakt' }));
    expect(screen.getByRole('menuitem', { name: 'Duplizieren' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });

  it('deletes only after the confirmation', async () => {
    const { user, ydoc } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />
    );
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Hero-Bild' }));
    await user.click(screen.getByRole('menuitem', { name: 'Baustein löschen' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Hero-Bild löschen?' });
    expect(types(ydoc)).toContain('heroImage');
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    expect(types(ydoc)).not.toContain('heroImage');
  });

  it('moves focus to the next row after a delete', async () => {
    const { user } = renderWithDraft(<PagePanel selectedBlockId={null} onSelectBlock={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Hero-Bild' }));
    await user.click(screen.getByRole('menuitem', { name: 'Baustein löschen' }));
    await user.click(
      within(screen.getByRole('alertdialog', { name: 'Hero-Bild löschen?' })).getByRole('button', {
        name: 'Löschen',
      })
    );
    expect(screen.getByRole('button', { name: 'Themen' })).toHaveFocus();
  });

  it('selects a block from the list', async () => {
    const onSelect = vi.fn();
    const { user, ydoc } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={onSelect} />
    );
    await user.click(screen.getByRole('button', { name: 'Kontakt' }));
    expect(onSelect).toHaveBeenCalledWith(
      blocksOf(decodeSiteDraft(ydoc)).find((b) => b.type === 'contact')?.id
    );
  });

  it('has no axe violations', async () => {
    const { container } = renderWithDraft(
      <PagePanel selectedBlockId={blocksOf(BASE_DRAFT)[1]?.id ?? null} onSelectBlock={() => {}} />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('BlocksPanel', () => {
  it('offers the new blocks in the registry order', () => {
    renderWithDraft(<BlocksPanel selectedBlockId={null} onAdded={() => {}} />);
    const names = within(screen.getByRole('list', { name: 'Baustein hinzufügen' }))
      .getAllByRole('button')
      .map((button) => button.textContent ?? '');
    const labels = [
      'Über mich',
      'Textabschnitt',
      'Zitat',
      'Hero-Bild',
      'Themen',
      'Kernpunkte',
      'Erfolge',
      'Fragen und Antworten',
      'Aktionen',
      'Aufruf-Band',
      'Neueste Artikel',
      'Instagram',
      'Kontakt',
    ];
    expect(names).toHaveLength(labels.length);
    labels.forEach((label, i) => expect(names[i]).toContain(label));
  });

  it('offers the block „Chat“ only where Chatbots are open', () => {
    const list = () =>
      within(screen.getByRole('list', { name: 'Baustein hinzufügen' }))
        .getAllByRole('button')
        .map((button) => button.textContent ?? '');
    const first = renderWithDraft(<BlocksPanel selectedBlockId={null} onAdded={() => {}} />);
    expect(list().some((name) => name.includes('Chat'))).toBe(false);
    first.unmount();
    chatbots.available = true;
    try {
      renderWithDraft(<BlocksPanel selectedBlockId={null} onAdded={() => {}} />);
      const names = list();
      expect(names[names.findIndex((n) => n.includes('Neueste Artikel')) + 1]).toContain('Chat');
    } finally {
      chatbots.available = false;
    }
  });

  it('adds after the selected block and reports the new id', async () => {
    const onAdded = vi.fn();
    const about = blocksOf(BASE_DRAFT).find((b) => b.type === 'about');
    const { user, ydoc } = renderWithDraft(
      <BlocksPanel selectedBlockId={about?.id ?? null} onAdded={onAdded} />
    );
    await user.click(screen.getByRole('button', { name: /^Themen/ }));
    const blocks = blocksOf(decodeSiteDraft(ydoc));
    const aboutIndex = blocks.findIndex((b) => b.id === about?.id);
    expect(blocks[aboutIndex + 1]?.type).toBe('themes');
    expect(onAdded).toHaveBeenCalledWith(blocks[aboutIndex + 1]?.id);
  });

  it('adds at the end without a selection', async () => {
    const { user, ydoc } = renderWithDraft(
      <BlocksPanel selectedBlockId={null} onAdded={() => {}} />
    );
    await user.click(screen.getByRole('button', { name: /^Über mich/ }));
    expect(types(ydoc).at(-1)).toBe('about');
  });

  it('swaps the look of the head on the home page instead of adding one', async () => {
    const { user, ydoc } = renderWithDraft(
      <BlocksPanel selectedBlockId={null} onAdded={() => {}} />
    );
    const head = screen.getByRole('list', { name: 'Kopfbereich' });
    expect(within(head).getByRole('button', { name: /^Porträt/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await user.click(within(head).getByRole('button', { name: /^Karte/ }));
    expect(within(head).getByRole('button', { name: /^Karte/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    const heads = blocksOf(decodeSiteDraft(ydoc)).filter((b) => b.type === 'hero');
    expect(heads).toHaveLength(1);
    expect(heads[0]).toMatchObject({ layout: 'karte' });
  });

  it('offers no head on a further page', () => {
    useEditorStore.setState({ pageId: 'p2' });
    renderWithDraft(
      <BlocksPanel selectedBlockId={null} onAdded={() => {}} />,
      withPages(further('p2', 'themen', 'Themen'))
    );
    expect(screen.queryByRole('list', { name: 'Kopfbereich' })).toBeNull();
    useEditorStore.setState({ pageId: null });
  });

  it('adds at the place picked with „+“, ahead of the selection, and names it', async () => {
    const [hero, about] = blocksOf(BASE_DRAFT);
    useEditorStore.getState().insertAfter(hero!.id);
    try {
      const { user, ydoc } = renderWithDraft(
        <BlocksPanel selectedBlockId={about?.id ?? null} onAdded={() => {}} />
      );
      expect(screen.getByText(/Neue Bausteine kommen hinter „Kopfbereich“/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /^Zitat/ }));
      expect(types(ydoc)[1]).toBe('quote');
    } finally {
      useEditorStore.setState({ insertTarget: null, sidebarTab: null });
    }
  });

  it('offers no hero and greys out types at their limit', () => {
    renderWithDraft(<BlocksPanel selectedBlockId={null} onAdded={() => {}} />);
    expect(screen.queryByRole('button', { name: /^Kopfbereich/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Kontakt/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Themen/ })).toBeEnabled();
  });

  it('shows the hidden Instagram block instead of adding a second one', async () => {
    const onAdded = vi.fn();
    const { user, ydoc } = renderWithDraft(
      <BlocksPanel selectedBlockId={null} onAdded={onAdded} />
    );
    const instagram = () => blocksOf(decodeSiteDraft(ydoc)).filter((b) => b.type === 'socialFeed');
    expect(instagram()).toHaveLength(1);
    expect(instagram()[0]?.hidden).toBe(true);
    await user.click(screen.getByRole('button', { name: /^Instagram/ }));
    expect(instagram()).toHaveLength(1);
    expect(instagram()[0]?.hidden).toBeUndefined();
    expect(onAdded).toHaveBeenCalledWith(instagram()[0]?.id);
    expect(screen.getByRole('button', { name: /^Instagram/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Themen/ })).toBeEnabled();
  });

  it('marks on the canvas where a pointed-at block would land', async () => {
    const about = blocksOf(BASE_DRAFT).find((b) => b.type === 'about');
    const { user } = renderWithDraft(
      <BlocksPanel selectedBlockId={about?.id ?? null} onAdded={() => {}} />
    );
    const themes = screen.getByRole('button', { name: /^Themen/ });
    await user.hover(themes);
    expect(useEditorStore.getState().insertPreview).toEqual({
      afterBlockId: about?.id,
      label: 'Themen kommt hier hin',
    });
    await user.unhover(themes);
    expect(useEditorStore.getState().insertPreview).toBeNull();
    // A hidden block comes back in place; there is nothing to mark.
    await user.hover(screen.getByRole('button', { name: /^Instagram/ }));
    expect(useEditorStore.getState().insertPreview).toBeNull();
  });

  it('greys out everything on a full page', () => {
    const blocks: SiteBlock[] = [
      defaultSiteBlock('hero', newId),
      ...Array.from({ length: SITE_BLOCKS_MAX - 1 }, () => defaultSiteBlock('about', newId)),
    ];
    renderWithDraft(<BlocksPanel selectedBlockId={null} onAdded={() => {}} />, { blocks });
    for (const button of within(
      screen.getByRole('list', { name: 'Baustein hinzufügen' })
    ).getAllByRole('button')) {
      expect(button).toBeDisabled();
    }
  });
});

const further = (id: string, slug: string, title: string, blocks: SiteBlock[] = []): SitePage => ({
  id,
  slug,
  title,
  blocks,
});
const withPages = (...extra: SitePage[]) => ({ pages: [...BASE_DRAFT.pages, ...extra] });
const resetPage = () => useEditorStore.setState({ pageId: null, selection: null });

describe('PagePanel pages', () => {
  beforeEach(resetPage);
  afterEach(resetPage);

  it('lists the home page first, marks the current page and switches on click', async () => {
    const { user } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />,
      withPages(further('p2', 'ueber-mich', 'Über mich'), further('p3', 'themen', 'Themen'))
    );
    const rows = within(screen.getByRole('list', { name: 'Seiten der Website' })).getAllByRole(
      'button'
    );
    expect(rows.map((row) => row.textContent)).toEqual(['Startseite', 'Über mich', 'Themen']);
    expect(rows[0]).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByLabelText('Pfad')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unterseite löschen' })).toBeNull();

    await user.click(rows[1]!);
    expect(useEditorStore.getState().pageId).toBe('p2');
    expect(screen.getByRole('button', { name: 'Über mich' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByLabelText('Titel der Unterseite')).toHaveValue('Über mich');
    expect(screen.getByLabelText('Pfad')).toHaveValue('ueber-mich');
    // The outline now lists the further page's blocks only.
    expect(screen.queryByRole('button', { name: 'Kopfbereich' })).toBeNull();
  });

  it('adds a page from a template after the current page and switches to it', async () => {
    const { user, ydoc } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />,
      withPages(further('p2', 'ueber-mich', 'Über mich'))
    );
    await user.click(screen.getByRole('button', { name: 'Unterseite hinzufügen' }));
    const chooser = screen.getByRole('list', { name: 'Vorlage für die Unterseite' });
    expect(within(chooser).getAllByRole('button')).toHaveLength(4);
    expect(within(chooser).getByText('Aufruf, Aktionen, Kontakt')).toBeInTheDocument();
    await user.click(within(chooser).getByRole('button', { name: /^Mitmachen/ }));
    const pages = decodeSiteDraft(ydoc).pages;
    expect(pages.map((p) => p.title)).toEqual(['', 'Mitmachen', 'Über mich']);
    expect(useEditorStore.getState().pageId).toBe(pages[1]?.id);
    expect(pages[1]?.blocks.map((b) => b.type)).toEqual(['callout', 'actions', 'contact']);
  });

  it('disables adding at the page limit and says why', () => {
    const extra = Array.from({ length: SITE_PAGES_MAX - 1 }, (_, i) =>
      further(`q${i}`, `seite-${i}`, `Seite ${i}`)
    );
    renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />,
      withPages(...extra)
    );
    const add = screen.getByRole('button', { name: 'Unterseite hinzufügen' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(`Mehr als ${SITE_PAGES_MAX} Seiten gehen nicht.`);
  });

  it('writes a valid path and shows the message for a reserved or taken one', async () => {
    useEditorStore.setState({ pageId: 'p2' });
    const { user, ydoc } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />,
      withPages(further('p2', 'ueber-mich', 'Über mich'), further('p3', 'themen', 'Themen'))
    );
    const slug = screen.getByLabelText('Pfad');
    const stored = () => decodeSiteDraft(ydoc).pages[1]?.slug;

    await user.clear(slug);
    await user.type(slug, 'impressum');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Diesen Pfad belegen schon Impressum, Datenschutz oder das Blog'
    );
    expect(slug).toBeInvalid();
    expect(stored()).not.toBe('impressum');

    await user.clear(slug);
    await user.type(slug, 'themen');
    expect(screen.getByRole('alert')).toHaveTextContent('Diesen Pfad hat schon eine andere Seite');
    expect(stored()).not.toBe('themen');

    await user.clear(slug);
    await user.type(slug, 'wer-ich-bin');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(stored()).toBe('wer-ich-bin');
  });

  it('renames without touching the path, hides and moves a page', async () => {
    useEditorStore.setState({ pageId: 'p3' });
    const { user, ydoc } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />,
      withPages(further('p2', 'ueber-mich', 'Über mich'), further('p3', 'themen', 'Themen'))
    );
    const title = screen.getByLabelText('Titel der Unterseite');
    await user.type(title, ' neu');
    expect(decodeSiteDraft(ydoc).pages[2]).toMatchObject({ title: 'Themen neu', slug: 'themen' });

    await user.click(screen.getByRole('button', { name: 'Ausblenden' }));
    expect(decodeSiteDraft(ydoc).pages[2]?.hidden).toBe(true);
    expect(screen.getByRole('button', { name: 'Einblenden' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Unterseite nach oben' }));
    expect(
      decodeSiteDraft(ydoc)
        .pages.map((p) => p.id)
        .slice(1)
    ).toEqual(['p3', 'p2']);
    expect(screen.getByRole('button', { name: 'Unterseite nach oben' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });

  it('deletes a page only after the confirmation and falls back to home', async () => {
    useEditorStore.setState({ pageId: 'p2' });
    const { user, ydoc } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />,
      withPages(further('p2', 'ueber-mich', 'Über mich'))
    );
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Unterseite löschen?' });
    expect(dialog).toHaveTextContent('Ihre Bausteine werden mit gelöscht.');
    expect(decodeSiteDraft(ydoc).pages).toHaveLength(2);
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    expect(decodeSiteDraft(ydoc).pages).toHaveLength(1);
    expect(useEditorStore.getState().pageId).toBeNull();
  });

  it('has no axe violations with a further page open', async () => {
    useEditorStore.setState({ pageId: 'p2' });
    const { container } = renderWithDraft(
      <PagePanel selectedBlockId={null} onSelectBlock={() => {}} />,
      withPages(further('p2', 'ueber-mich', 'Über mich', [defaultSiteBlock('text', newId)]))
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('BlocksPanel on a further page', () => {
  beforeEach(resetPage);
  afterEach(resetPage);

  it('adds into the current page, behind the selected block', async () => {
    useEditorStore.setState({ pageId: 'p2' });
    const text = defaultSiteBlock('text', newId);
    const { user, ydoc } = renderWithDraft(
      <BlocksPanel selectedBlockId={text.id} onAdded={() => {}} />,
      withPages(further('p2', 'ueber-mich', 'Über mich', [text]))
    );
    expect(screen.queryByRole('button', { name: /^Kopfbereich/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Zitat/ }));
    const pages = decodeSiteDraft(ydoc).pages;
    expect(pages[1]?.blocks.map((b) => b.type)).toEqual(['text', 'quote']);
    expect(pages[0]?.blocks).toHaveLength(BASE_DRAFT.pages[0]!.blocks.length);
  });
});
