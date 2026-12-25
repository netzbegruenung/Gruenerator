import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CreatePreviewPage } from './CreatePreviewPage';

vi.mock('../SitesContext', () => ({
  useAuth: () => ({ user: { display_name: 'Anna Beispiel', locale: 'de-DE' } }),
}));
vi.mock('../hooks/useSite', () => ({
  useCreateSite: () => ({ publicOrigin: 'https://grsites.de' }),
  useSiteByHandle: () => ({ site: null, locale: null }),
}));

vi.mock('../preview/SitePreviewFrame', () => ({ SitePreviewFrame: () => null }));

const posted: unknown[] = [];

/** What the app's WebView delivers: a string on `window` (iOS) or `document` (Android). */
function fromHost(message: unknown) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  });
}

function renderPage(search = '') {
  return render(
    <MemoryRouter initialEntries={[`/sites/erstellen/vorschau${search}`]}>
      <CreatePreviewPage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  posted.length = 0;
  (
    window as unknown as { ReactNativeWebView: { postMessage: (m: string) => void } }
  ).ReactNativeWebView = { postMessage: (m: string) => posted.push(JSON.parse(m)) };
});
afterEach(() => {
  delete (window as unknown as { ReactNativeWebView?: unknown }).ReactNativeWebView;
});

describe('CreatePreviewPage', () => {
  it('meldet SITE_PREVIEW_READY nach dem Mount genau einmal', () => {
    const { rerender } = renderPage();
    rerender(
      <MemoryRouter initialEntries={['/sites/erstellen/vorschau']}>
        <CreatePreviewPage />
      </MemoryRouter>
    );
    expect(
      posted.filter((m) => (m as { type: string }).type === 'SITE_PREVIEW_READY')
    ).toHaveLength(1);
  });

  it('zeigt vor der ersten Skizze das Pixelspiel mit dem Vornamen aus ?vorname', () => {
    renderPage('?vorname=Mira');
    expect(screen.getByRole('button', { name: /Mira/ })).toBeTruthy();
  });

  it('zeichnet die Skizze aus einer SITE_PREVIEW_SKETCH-Nachricht', () => {
    renderPage();
    fromHost({
      type: 'SITE_PREVIEW_SKETCH',
      detail: { name: 'Anna Beispiel', ueber: 'Für Kiel.' },
    });
    expect(screen.getAllByText(/Anna Beispiel/).length).toBeGreaterThan(0);
  });

  it('verwirft eine Skizze in falscher Form', () => {
    renderPage('?vorname=Mira');
    fromHost({ type: 'SITE_PREVIEW_SKETCH', detail: { name: 42 } });
    expect(screen.getByRole('button', { name: /Mira/ })).toBeTruthy();
  });
});
