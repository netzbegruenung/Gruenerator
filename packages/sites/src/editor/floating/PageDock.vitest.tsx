import { act, fireEvent, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
  useSitesPaths: () => ({
    site: (handle: string) => `/sites/${handle}`,
    blog: (handle: string) => `/sites/${handle}/blog`,
  }),
}));

import { BASE_DRAFT } from '../../draft/testDoc';
import { useEditorPrefs } from '../../stores/editorPrefsStore';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { PageDock } from './PageDock';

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

function Address() {
  return <output aria-label="Adresse">{useLocation().pathname}</output>;
}

const renderDock = () =>
  renderWithDraft(
    <MemoryRouter initialEntries={['/sites/anna']}>
      <PageDock doc={document} handle="anna" postsLive={2} />
      <Address />
    </MemoryRouter>
  );

const reset = () => {
  useEditorStore.setState({ dockMenu: null, sidebarTab: null, pageId: null, selection: null });
  useEditorPrefs.setState({ multiPage: false, layers: false });
};
const withPages = () => useEditorPrefs.setState({ multiPage: true });
const withLayers = () => useEditorPrefs.setState({ layers: true });

const scrollTo = (y: number) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  fireEvent.scroll(window);
};

describe('PageDock', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    reset();
    scrollTo(0);
  });

  const buttonsOf = () =>
    within(screen.getByRole('toolbar', { name: 'Seite' }))
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));

  it('renders nothing until layers or pages are switched on', () => {
    renderDock();
    expect(screen.queryByRole('toolbar', { name: 'Seite' })).toBeNull();
  });

  it('offers only the layers of a one-page site', async () => {
    withLayers();
    const { container } = renderDock();
    expect(buttonsOf()).toEqual(['Ebenen']);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('offers only the page switch when layers are off', () => {
    withPages();
    renderDock();
    expect(buttonsOf()).toEqual(['Seite wechseln: Startseite']);
  });

  it('adds the page switch once more pages are switched on', () => {
    withLayers();
    withPages();
    renderDock();
    expect(buttonsOf()).toEqual(['Seite wechseln: Startseite', 'Ebenen']);
  });

  it('keeps the page switch while the site has subpages', () => {
    withLayers();
    renderWithDraft(
      <MemoryRouter initialEntries={['/sites/anna']}>
        <PageDock doc={document} handle="anna" postsLive={0} />
      </MemoryRouter>,
      { pages: [...BASE_DRAFT.pages, { id: 'p2', slug: 'themen', title: 'Themen', blocks: [] }] }
    );
    expect(buttonsOf()).toEqual(['Seite wechseln: Startseite', 'Ebenen']);
  });

  it('opens the layers and the pages, one at a time', async () => {
    withLayers();
    withPages();
    const { user } = renderDock();
    await user.click(screen.getByRole('button', { name: 'Ebenen' }));
    expect(screen.getByRole('list', { name: 'Bausteine der Seite' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seite wechseln: Startseite' }));
    expect(screen.queryByRole('list', { name: 'Bausteine der Seite' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Seiten der Website' })).toBeInTheDocument();
    expect(screen.getByText('2 Artikel live')).toBeInTheDocument();
  });

  it('leads to the blog from the pages menu', async () => {
    withPages();
    const { user } = renderDock();
    await user.click(screen.getByRole('button', { name: 'Seite wechseln: Startseite' }));
    await user.click(screen.getByRole('button', { name: /^Blog/ }));
    expect(screen.getByRole('status', { name: 'Adresse' })).toHaveTextContent('/sites/anna/blog');
  });

  it('opens the pages menu when a publish issue points at a page field', () => {
    withPages();
    renderDock();
    act(() => useEditorStore.getState().focusPath('page', 'pages.p2.slug'));
    expect(screen.getByRole('list', { name: 'Seiten der Website' })).toBeInTheDocument();
  });

  it('shows only the page switch on a phone, the layers are in the tab bar', () => {
    setViewport(true);
    withLayers();
    withPages();
    renderDock();
    expect(buttonsOf()).toEqual(['Seite wechseln: Startseite']);
  });

  it('renders nothing on a phone without more pages', () => {
    setViewport(true);
    withLayers();
    renderDock();
    expect(screen.queryByRole('toolbar', { name: 'Seite' })).toBeNull();
  });

  it('shrinks to its icons on the way down and closes its menu', async () => {
    withLayers();
    const { user } = renderDock();
    await user.click(screen.getByRole('button', { name: 'Ebenen' }));
    act(() => {
      scrollTo(10);
      scrollTo(60);
    });
    expect(useEditorStore.getState().dockMenu).toBeNull();
    const label = screen.getByText('Ebenen', { selector: 'span' });
    expect(label).toHaveClass('max-w-0');
    act(() => scrollTo(20));
    expect(label).not.toHaveClass('max-w-0');
  });
});
