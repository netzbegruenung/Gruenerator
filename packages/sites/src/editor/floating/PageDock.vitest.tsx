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

import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { PageDock } from './PageDock';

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

const reset = () =>
  useEditorStore.setState({ dockMenu: null, sidebarTab: null, pageId: null, selection: null });

const scrollTo = (y: number) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  fireEvent.scroll(window);
};

describe('PageDock', () => {
  afterEach(() => {
    reset();
    scrollTo(0);
  });

  it('names the page, the order and adding a block', async () => {
    const { container } = renderDock();
    const bar = screen.getByRole('toolbar', { name: 'Seite' });
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Seite wechseln: Startseite', 'Reihenfolge der Bausteine', 'Baustein hinzufügen']);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('opens the block order and the pages, one at a time', async () => {
    const { user } = renderDock();
    await user.click(screen.getByRole('button', { name: 'Reihenfolge der Bausteine' }));
    expect(screen.getByRole('list', { name: 'Bausteine der Seite' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seite wechseln: Startseite' }));
    expect(screen.queryByRole('list', { name: 'Bausteine der Seite' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Seiten der Website' })).toBeInTheDocument();
    expect(screen.getByText('2 Artikel live')).toBeInTheDocument();
  });

  it('leads to the blog from the pages menu', async () => {
    const { user } = renderDock();
    await user.click(screen.getByRole('button', { name: 'Seite wechseln: Startseite' }));
    await user.click(screen.getByRole('button', { name: /^Blog/ }));
    expect(screen.getByRole('status', { name: 'Adresse' })).toHaveTextContent('/sites/anna/blog');
  });

  it('opens the block picker in the sidebar', async () => {
    const { user } = renderDock();
    await user.click(screen.getByRole('button', { name: 'Baustein hinzufügen' }));
    expect(useEditorStore.getState().sidebarTab).toBe('bausteine');
  });

  it('opens the pages menu when a publish issue points at a page field', () => {
    renderDock();
    act(() => useEditorStore.getState().focusPath('page', 'pages.p2.slug'));
    expect(screen.getByRole('list', { name: 'Seiten der Website' })).toBeInTheDocument();
  });

  it('shrinks to its icons on the way down and closes its menu', async () => {
    const { user } = renderDock();
    await user.click(screen.getByRole('button', { name: 'Reihenfolge der Bausteine' }));
    act(() => {
      scrollTo(10);
      scrollTo(60);
    });
    expect(useEditorStore.getState().dockMenu).toBeNull();
    const label = screen.getByText('Reihenfolge');
    expect(label).toHaveClass('max-w-0');
    act(() => scrollTo(20));
    expect(label).not.toHaveClass('max-w-0');
  });
});
