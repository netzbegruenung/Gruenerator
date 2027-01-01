import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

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

const renderDock = () => renderWithDraft(<PageDock doc={document} />);

const reset = () => {
  useEditorStore.setState({ dockMenu: null, sidebarTab: null, pageId: null, selection: null });
  useEditorPrefs.setState({ layers: false });
};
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

  it('renders nothing until layers are switched on', () => {
    renderDock();
    expect(screen.queryByRole('toolbar', { name: 'Seite' })).toBeNull();
  });

  it('offers and opens the layers', async () => {
    withLayers();
    const { container, user } = renderDock();
    expect(buttonsOf()).toEqual(['Ebenen']);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Ebenen' }));
    expect(screen.getByRole('list', { name: 'Bausteine der Seite' })).toBeInTheDocument();
  });

  it('renders nothing on a phone, the layers are in the tab bar', () => {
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
