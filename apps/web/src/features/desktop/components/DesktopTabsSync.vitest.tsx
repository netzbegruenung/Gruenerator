import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDocumentTitle } from '../../../components/hooks/useDocumentTitle';
import { useDesktopTabsStore } from '../../../stores/desktopTabsStore';
import { renderWithProviders, screen } from '../../../test-utils';

import DesktopTabsSync, { internalRoute } from './DesktopTabsSync';

const tabs = () => useDesktopTabsStore.getState().tabs.map((tab) => tab.route);

beforeEach(() => useDesktopTabsStore.getState().reset());
afterEach(() => vi.restoreAllMocks());

function renderApp() {
  return renderWithProviders(
    <>
      <DesktopTabsSync />
      <Link to="/docs/alt">Alter Link</Link>
      <a href="/office/neu" target="_blank" rel="noreferrer">
        Dokument öffnen
      </a>
      <button type="button" onClick={() => window.open('/studio/canvas/c1', '_blank')}>
        Im Studio öffnen
      </button>
      <Link to="/login">Abmelden</Link>
      <Routes>
        <Route path="/docs/:id" element={<Navigate to="/office/alt" replace />} />
        <Route path="*" element={null} />
      </Routes>
    </>
  );
}

describe('DesktopTabsSync', () => {
  it('öffnet Weiterleitungen und Links auf einen neuen Tab als App-Tab', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('link', { name: 'Alter Link' }));
    expect(tabs()).toEqual(['/office/alt']);
    await user.click(screen.getByRole('link', { name: 'Dokument öffnen' }));
    await user.click(screen.getByRole('button', { name: 'Im Studio öffnen' }));
    expect(tabs()).toEqual(['/office/alt', '/office/neu', '/studio/canvas/c1']);
    expect(useDesktopTabsStore.getState().startRoute).not.toBe('/docs/alt');
  });

  it('vergisst die Tabs auf der Login-Seite', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('link', { name: 'Alter Link' }));
    await user.click(screen.getByRole('link', { name: 'Abmelden' }));
    expect(tabs()).toEqual([]);
  });

  it('lässt fremde Seiten, Dateien und die Druckansicht in Ruhe', () => {
    expect(internalRoute('https://example.org/office/a')).toBeNull();
    expect(internalRoute('/api/share/x/download')).toBeNull();
    expect(internalRoute('/files/a.pdf')).toBeNull();
    expect(internalRoute('blob:http://localhost/1')).toBeNull();
    expect(internalRoute('/office/a?present=1&print-pdf')).toBeNull();
    expect(internalRoute('/erklaert/klima-x1')).toBe('/erklaert/klima-x1');
  });

  it('öffnet jeden Artikel der Doku in einem eigenen Tab', () => {
    const { visit } = useDesktopTabsStore.getState();
    for (const path of ['/docs/guides/a', '/docs/guides/a/', '/docs/guides/b#c']) {
      const route = new URL(internalRoute(`https://doku.gruenerator.eu${path}`)!, 'http://x');
      visit(route.pathname, route.hash, false);
    }
    expect(tabs()).toEqual(['/doku/docs/guides/a/', '/doku/docs/guides/b#c']);
  });
});

describe('useDocumentTitle', () => {
  function Page() {
    useDocumentTitle('Haushaltsrede');
    return null;
  }

  it('benennt den Tab nach dem Inhalt', () => {
    window.history.replaceState(null, '', '/office/a');
    useDesktopTabsStore.getState().visit('/office/a', '', false);
    renderWithProviders(<Page />);
    expect(useDesktopTabsStore.getState().tabs[0]?.title).toBe('Haushaltsrede');
    window.history.replaceState(null, '', '/');
  });
});
