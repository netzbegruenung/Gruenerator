import { act, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const assistant = vi.hoisted(() => ({
  current: null as null | { Provider: unknown; Panel: () => unknown },
}));
const chatbots = vi.hoisted(() => ({ available: false }));
vi.mock('../../hooks/useChatbots', () => ({ useChatbots: () => chatbots }));

const languages = vi.hoisted(() => ({ enabled: false }));
vi.mock('../../hooks/useSiteLanguages', () => ({ useLanguagesEnabled: () => languages.enabled }));
vi.mock('../../components/editor/settings/LanguageSettings', () => ({
  LanguageSettings: () => <p>Übersetzungen</p>,
}));

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
  useSitesAssistant: () => assistant.current,
  useSitesPaths: () => ({
    site: (handle: string) => `/sites/${handle}`,
    blog: (handle: string) => `/sites/${handle}/blog`,
  }),
}));

// The rail is off on a desktop for now (`DESKTOP_RAIL`); its tests run with it on, and the
// no-rail tests switch it off.
const rail = vi.hoisted(() => ({ on: true }));
vi.mock('./tabs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    get DESKTOP_RAIL() {
      return rail.on;
    },
  };
});

// The tab contents have their own tests; here they only need to be recognisable.
vi.mock('../../components/editor/settings/SettingsPanel', () => ({
  SettingsPanel: () => <p>Adresse, Impressum und Domain</p>,
}));
vi.mock('../canvas/SelectionForm', () => ({
  SelectionForm: ({ selection, panel }: { selection: { blockId: string }; panel: string }) => (
    <p>
      Formular {panel} {selection.blockId}
    </p>
  ),
}));

import { removeSiteBlock } from '@gruenerator/contracts/site-ydoc';

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { useEditorPrefs } from '../../stores/editorPrefsStore';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { SiteSidebarPanel, SiteSidebarTabs } from './SiteSidebar';

function setViewport(mobile: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: mobile && query.includes('max-width'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  );
}

const reset = () =>
  useEditorStore.setState({
    selection: null,
    elementPanel: null,
    sidebarTab: null,
    focusedField: null,
    highlightedElement: null,
    previewScrolled: false,
    dockMenu: null,
  });

function Location() {
  return <output aria-label="Adresse">{useLocation().pathname}</output>;
}

function renderSidebar({
  handle,
  blogOpen,
  hasBlog,
}: { handle?: string; blogOpen?: boolean; hasBlog?: boolean } = {}) {
  return renderWithDraft(
    <MemoryRouter initialEntries={[blogOpen ? '/sites/anna/blog' : '/sites/anna']}>
      <div data-editor-chrome-root="">
        <SiteSidebarTabs handle={handle} blogOpen={blogOpen} hasBlog={hasBlog} />
        <SiteSidebarPanel />
      </div>
      <Location />
    </MemoryRouter>
  );
}

const about = blocksOf(BASE_DRAFT).find((b) => b.type === 'about');

beforeEach(() => {
  reset();
  useEditorPrefs.setState({ layers: false });
  setViewport(false);
});
afterEach(() => {
  act(reset);
  vi.unstubAllGlobals();
  assistant.current = null;
  languages.enabled = false;
  rail.on = true;
});

describe('site sidebar', () => {
  it('opens a tab panel from the rail and closes it with the same tab', async () => {
    const { user, container } = renderSidebar();
    const nav = screen.getByRole('navigation', { name: 'Bereiche der Website' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Bausteine hinzufügen', 'Einstellungen']);

    await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
    expect(screen.getByRole('region', { name: 'Einstellungen' })).toHaveTextContent(
      'Adresse, Impressum und Domain'
    );
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
    expect(screen.queryByRole('region', { name: 'Einstellungen' })).toBeNull();
  });

  it('shows the block form for the selection and swaps it for a tab', async () => {
    const { user } = renderSidebar();
    act(() => {
      useEditorStore.getState().select({ blockId: about?.id ?? '', itemId: null, path: null });
      useEditorStore.getState().openElementPanel('details');
    });
    expect(screen.getByRole('region', { name: 'Über mich' })).toHaveTextContent(
      `Formular details ${about?.id}`
    );

    await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
    expect(screen.getByRole('region', { name: 'Einstellungen' })).toHaveTextContent(
      'Adresse, Impressum und Domain'
    );
    expect(useEditorStore.getState().elementPanel).toBeNull();
  });

  it('opens the settings with the Impressum when a publish issue points there', () => {
    renderSidebar();
    act(() => useEditorStore.getState().focusPath('legal', 'legal.name'));
    expect(screen.getByRole('region', { name: 'Einstellungen' })).toHaveTextContent(
      'Adresse, Impressum und Domain'
    );
  });

  it('selects a new block and opens its form after adding it', async () => {
    const { user } = renderSidebar();
    await user.click(screen.getByRole('button', { name: 'Bausteine hinzufügen' }));
    await user.click(screen.getByRole('button', { name: /^Themen/ }));
    const { selection, elementPanel, sidebarTab } = useEditorStore.getState();
    expect(sidebarTab).toBeNull();
    expect(elementPanel).toBe('details');
    expect(screen.getByRole('region', { name: 'Themen' })).toHaveTextContent(
      `Formular details ${selection?.blockId}`
    );
  });

  it('drops a selection whose block was deleted', () => {
    const { ydoc } = renderSidebar();
    act(() => {
      useEditorStore.getState().select({ blockId: about?.id ?? '', itemId: null, path: null });
      useEditorStore.getState().openElementPanel('details');
    });
    act(() => {
      removeSiteBlock(ydoc, about?.id ?? '');
    });
    expect(useEditorStore.getState().selection).toBeNull();
    expect(screen.queryByRole('region', { name: 'Über mich' })).toBeNull();
  });

  it('is a bottom bar with a sheet on a phone', async () => {
    setViewport(true);
    const { user } = renderSidebar();
    await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
    const sheet = document.getElementById('canvas-sidebar-panel');
    expect(sheet?.tagName).toBe('SECTION');
    expect(sheet).toHaveAttribute('aria-label', 'Einstellungen');
  });

  it('floats as a pill over the preview on a phone, and docks under an open sheet', async () => {
    setViewport(true);
    const { user, container } = renderSidebar();
    const nav = screen.getByRole('navigation', { name: 'Bereiche der Website' });
    expect(nav).toHaveClass('absolute', 'rounded-full', 'backdrop-blur-xl');
    expect(nav).not.toHaveClass('order-2');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
    expect(nav).toHaveClass('order-2');
    expect(nav).not.toHaveClass('absolute');
    // The bar still switches tabs while the sheet is open.
    await user.click(screen.getByRole('button', { name: 'Bausteine hinzufügen' }));
    expect(screen.getByRole('button', { name: 'Bausteine hinzufügen' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Einstellungen' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  it('shrinks to a small pill while the preview is scrolled down, as on iOS 26', async () => {
    setViewport(true);
    const { user, container } = renderSidebar();
    const nav = screen.getByRole('navigation', { name: 'Bereiche der Website' });
    act(() => useEditorStore.getState().setPreviewScrolled(true));
    expect(within(nav).getAllByRole('button')).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();
    // A tap opens it again, until the preview has scrolled back up.
    await user.click(within(nav).getByRole('button', { name: 'Bereiche einblenden' }));
    expect(within(nav).getByRole('button', { name: 'Einstellungen' })).toBeInTheDocument();
    act(() => useEditorStore.getState().setPreviewScrolled(false));
    act(() => useEditorStore.getState().setPreviewScrolled(true));
    expect(within(nav).getAllByRole('button')).toHaveLength(1);
  });

  it('stays full on the desktop rail while the preview is scrolled', () => {
    renderSidebar();
    act(() => useEditorStore.getState().setPreviewScrolled(true));
    expect(screen.getByRole('button', { name: 'Einstellungen' })).toBeInTheDocument();
  });

  describe('layers entry', () => {
    const names = () =>
      within(screen.getByRole('navigation', { name: 'Bereiche der Website' }))
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'));

    it('is off by default, on a phone and on the desktop', () => {
      setViewport(true);
      renderSidebar({ handle: 'anna' });
      expect(names()).not.toContain('Ebenen');
    });

    it('is not on the desktop rail even when switched on', () => {
      useEditorPrefs.setState({ layers: true });
      renderSidebar({ handle: 'anna' });
      expect(names()).not.toContain('Ebenen');
    });

    it('is not in the blog workspace', () => {
      setViewport(true);
      useEditorPrefs.setState({ layers: true });
      renderSidebar({ handle: 'anna', blogOpen: true });
      expect(names()).not.toContain('Ebenen');
    });

    it('opens the layers above the bar, and a tab replaces them', async () => {
      setViewport(true);
      useEditorPrefs.setState({ layers: true });
      const { user, container } = renderSidebar({ handle: 'anna' });
      expect(names().at(-1)).toBe('Ebenen');
      const layers = screen.getByRole('button', { name: 'Ebenen' });
      expect(layers).toHaveAttribute('aria-expanded', 'false');
      await user.click(layers);
      expect(layers).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('list', { name: 'Bausteine der Seite' })).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
      await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
      expect(useEditorStore.getState().dockMenu).toBeNull();
      expect(screen.queryByRole('list', { name: 'Bausteine der Seite' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Ebenen' }));
      await user.click(screen.getByRole('button', { name: 'Ebenen' }));
      expect(screen.queryByRole('list', { name: 'Bausteine der Seite' })).toBeNull();
    });
  });

  it('leaves the blog out of the desktop rail: the site menu in the top bar leads there', () => {
    renderSidebar({ handle: 'anna' });
    const nav = screen.getByRole('navigation', { name: 'Bereiche der Website' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Bausteine hinzufügen', 'Einstellungen']);
  });

  it('on a phone leads to the blog workspace and back to the page with the panel open', async () => {
    setViewport(true);
    const { user, unmount } = renderSidebar({ handle: 'anna', hasBlog: true });
    const nav = screen.getByRole('navigation', { name: 'Bereiche der Website' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Bausteine hinzufügen', 'Blog', 'Einstellungen']);
    await user.click(screen.getByRole('button', { name: 'Blog' }));
    expect(screen.getByRole('status', { name: 'Adresse' })).toHaveTextContent('/sites/anna/blog');
    unmount();

    renderSidebar({ handle: 'anna', blogOpen: true });
    expect(screen.getByRole('button', { name: 'Blog' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'Bausteine hinzufügen' }));
    expect(screen.getByRole('status', { name: 'Adresse' })).toHaveTextContent(/^\/sites\/anna$/);
    expect(useEditorStore.getState().sidebarTab).toBe('bausteine');
  });

  it('on a phone shows the blog only while the site uses it', () => {
    setViewport(true);
    renderSidebar({ handle: 'anna' });
    expect(screen.queryByRole('button', { name: 'Blog' })).toBeNull();
  });

  it('on a phone makes room for the tools of a selected block', () => {
    setViewport(true);
    renderSidebar({ handle: 'anna' });
    act(() => useEditorStore.getState().select({ blockId: about!.id, itemId: null, path: null }));
    expect(screen.queryByRole('navigation', { name: 'Bereiche der Website' })).toBeNull();
    // With a form open the bar is back, docked below the sheet.
    act(() => useEditorStore.getState().openElementPanel('details'));
    expect(screen.getByRole('navigation', { name: 'Bereiche der Website' })).toBeInTheDocument();
  });

  it('has the tab „Sprachen“ only while languages are switched on', async () => {
    languages.enabled = true;
    setViewport(true);
    const { user } = renderSidebar({ handle: 'anna' });
    await user.click(screen.getByRole('button', { name: 'Sprachen' }));
    expect(await screen.findByText('Übersetzungen')).toBeInTheDocument();
  });

  it('offers the chat tab only when the host hands in a chat', async () => {
    renderSidebar();
    expect(screen.queryByRole('button', { name: 'Website per Chat bauen' })).toBeNull();
  });

  it('opens the chat tab and names the selected block above the thread', async () => {
    assistant.current = { Provider: null, Panel: () => <p>Chat-Verlauf</p> };
    const { user } = renderSidebar();
    act(() => useEditorStore.getState().select({ blockId: about!.id, itemId: null, path: null }));
    await user.click(screen.getByRole('button', { name: 'Website per Chat bauen' }));
    expect(screen.getByText('Chat-Verlauf')).toBeInTheDocument();
    expect(screen.getByText(/Bezieht sich auf/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Auswahl aufheben' }));
    expect(useEditorStore.getState().selection).toBeNull();
    expect(screen.queryByText(/Bezieht sich auf/)).toBeNull();
  });

  describe('desktop without the rail', () => {
    beforeEach(() => {
      rail.on = false;
    });

    it('shows a chat button instead of the rail and steps it aside while the chat is open', async () => {
      assistant.current = { Provider: null, Panel: () => <p>Chat-Verlauf</p> };
      const { user } = renderSidebar();
      expect(screen.queryByRole('navigation', { name: 'Bereiche der Website' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Website per Chat bauen' }));
      expect(useEditorStore.getState().sidebarTab).toBe('chat');
      expect(screen.queryByRole('button', { name: 'Website per Chat bauen' })).toBeNull();
    });

    it('closes the panel from its own heading row', async () => {
      assistant.current = { Provider: null, Panel: () => <p>Chat-Verlauf</p> };
      act(() => useEditorStore.getState().openSidebarTab('chat'));
      const { user } = renderSidebar();
      expect(screen.getByRole('heading', { name: 'Chat' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Chat schließen' }));
      expect(useEditorStore.getState().sidebarTab).toBeNull();
    });
  });
});
