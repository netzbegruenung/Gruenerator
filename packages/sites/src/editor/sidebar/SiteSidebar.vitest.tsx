import { act, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const assistant = vi.hoisted(() => ({
  current: null as null | { Provider: unknown; Panel: () => unknown },
}));
vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
  useSitesAssistant: () => assistant.current,
  useSitesPaths: () => ({
    site: (handle: string) => `/sites/${handle}`,
    blog: (handle: string) => `/sites/${handle}/blog`,
  }),
}));

// The tab contents have their own tests; here they only need to be recognisable.
vi.mock('../../components/editor/settings/SettingsPanel', () => ({
  SettingsPanel: () => <p>Adresse, Impressum und Domain</p>,
}));
vi.mock('../../components/editor/settings/DesignPanel', () => ({
  DesignPanel: () => <p>Design-Formular</p>,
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
  });

function Location() {
  return <output aria-label="Adresse">{useLocation().pathname}</output>;
}

function renderSidebar({ handle, blogOpen }: { handle?: string; blogOpen?: boolean } = {}) {
  return renderWithDraft(
    <MemoryRouter initialEntries={[blogOpen ? '/sites/anna/blog' : '/sites/anna']}>
      <div data-editor-chrome-root="">
        <SiteSidebarTabs handle={handle} blogOpen={blogOpen} />
        <SiteSidebarPanel />
      </div>
      <Location />
    </MemoryRouter>
  );
}

const about = blocksOf(BASE_DRAFT).find((b) => b.type === 'about');

beforeEach(() => {
  reset();
  setViewport(false);
});
afterEach(() => {
  act(reset);
  vi.unstubAllGlobals();
  assistant.current = null;
});

describe('site sidebar', () => {
  it('opens a tab panel from the rail and closes it with the same tab', async () => {
    const { user, container } = renderSidebar();
    const nav = screen.getByRole('navigation', { name: 'Bereiche der Website' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Bausteine hinzufügen', 'Seite ordnen', 'Design', 'Einstellungen']);

    await user.click(screen.getByRole('button', { name: 'Design' }));
    expect(screen.getByRole('region', { name: 'Design' })).toHaveTextContent('Design-Formular');
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Design' }));
    expect(screen.queryByRole('region', { name: 'Design' })).toBeNull();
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

  it('leads to the blog workspace and back to the page with the panel open', async () => {
    const { user, unmount } = renderSidebar({ handle: 'anna' });
    const nav = screen.getByRole('navigation', { name: 'Bereiche der Website' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Bausteine hinzufügen', 'Blog', 'Seite ordnen', 'Design', 'Einstellungen']);
    await user.click(screen.getByRole('button', { name: 'Blog' }));
    expect(screen.getByRole('status', { name: 'Adresse' })).toHaveTextContent('/sites/anna/blog');
    unmount();

    renderSidebar({ handle: 'anna', blogOpen: true });
    expect(screen.getByRole('button', { name: 'Blog' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'Bausteine hinzufügen' }));
    expect(screen.getByRole('status', { name: 'Adresse' })).toHaveTextContent(/^\/sites\/anna$/);
    expect(useEditorStore.getState().sidebarTab).toBe('bausteine');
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
});
