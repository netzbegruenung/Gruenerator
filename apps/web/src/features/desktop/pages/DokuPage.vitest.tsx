import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useDesktopTabsStore } from '../../../stores/desktopTabsStore';
import { renderWithProviders, screen } from '../../../test-utils';

import DokuPage from './DokuPage';

const ARTICLE = '/doku/docs/guides/a';

function renderArticle() {
  window.history.replaceState(null, '', ARTICLE);
  useDesktopTabsStore.getState().reset();
  useDesktopTabsStore.getState().visit(ARTICLE, '', false);
  renderWithProviders(<DokuPage />, { route: ARTICLE });
  return screen.getByTitle<HTMLIFrameElement>('Doku');
}

const tell = (source: Window | null, data: unknown, origin = 'https://doku.gruenerator.eu') =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  });

const tabTitle = () => useDesktopTabsStore.getState().tabs[0]?.title;

describe('DokuPage', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('zeigt den Artikel mit Schrägstrich am Ende, sonst leitet die Doku auf http um', () => {
    expect(renderArticle().src).toBe('https://doku.gruenerator.eu/docs/guides/a/');
  });

  it('nennt den Tab nach dem Artikel, hört aber nur auf die Doku', () => {
    const frame = renderArticle();
    tell(frame.contentWindow, { type: 'doku:title', title: 'Fremd' }, 'https://example.org');
    tell(window, { type: 'doku:title', title: 'Fremd' });
    expect(tabTitle()).toBe('Doku');
    tell(frame.contentWindow, { type: 'doku:title', title: 'Wolke einbinden' });
    expect(tabTitle()).toBe('Wolke einbinden');
  });

  it('öffnet Links aus der Doku heraus wie einen Klick in der App, nur http(s)', () => {
    const opened: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      opened.push(this.href);
    });
    const frame = renderArticle();
    tell(frame.contentWindow, { type: 'doku:open', url: 'javascript:alert(1)' });
    tell(frame.contentWindow, { type: 'doku:open', url: 'https://example.org/' });
    expect(opened).toEqual(['https://example.org/']);
  });
});
