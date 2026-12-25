import { type SiteLanguagesResponse, type SiteLanguageVersion } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getSiteLanguages: vi.fn(),
  updateSiteLanguages: vi.fn(),
  makeSiteLanguage: vi.fn(),
  deleteSiteLanguage: vi.fn(),
  getSiteTranslationTexts: vi.fn(),
  setSiteTranslationText: vi.fn(),
  getSiteEasyText: vi.fn(),
  setSiteEasyText: vi.fn(),
}));
vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => ({ sites: api }) }));
vi.mock('../../../hooks/useSite', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSite: () => ({
    site: { id: 's1', subdomain: 'anna' },
    role: 'admin',
    publicOrigin: 'https://grsites.de',
  }),
}));
vi.mock('../../../hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

import { LanguageSettings } from './LanguageSettings';

const version = (over: Partial<SiteLanguageVersion>): SiteLanguageVersion => ({
  language: 'en',
  status: 'ready',
  error: null,
  online: true,
  outdated: false,
  updated_at: '2026-12-25T00:00:00.000Z',
  ...over,
});
const reply = (body: Partial<SiteLanguagesResponse>, status = 200) => ({
  status,
  body: { enabled: true, notice: true, blocked: null, versions: [], ...body },
});

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <LanguageSettings />
    </QueryClientProvider>
  );
  return userEvent.setup();
}

describe('LanguageSettings', () => {
  beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset();
  });

  it('says why an unpublished Website cannot be translated, and offers nothing', async () => {
    api.getSiteLanguages.mockResolvedValue(reply({ blocked: 'unpublished' }));
    renderPanel();
    expect(await screen.findByText(/Veröffentliche deine Website zuerst/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Übersetzen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Seite erstellen' })).toBeNull();
  });

  it('starts the page in Leichter Sprache and shows that it is being written', async () => {
    api.getSiteLanguages.mockResolvedValue(reply({}));
    api.makeSiteLanguage.mockResolvedValue(
      reply(
        { versions: [version({ language: 'leichte-sprache', status: 'working', online: false })] },
        202
      )
    );
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Seite erstellen' }));
    expect(api.makeSiteLanguage).toHaveBeenCalledWith({
      params: { id: 's1', language: 'leichte-sprache' },
      body: {},
    });
    expect(await screen.findByText('Wird geschrieben …')).toBeTruthy();
  });

  it('links an online version and saves a correction', async () => {
    api.getSiteLanguages.mockResolvedValue(reply({ versions: [version({})] }));
    const texts = [{ key: 'k1', source: 'Mehr Bäume', text: 'More tree', manual: false }];
    api.getSiteTranslationTexts.mockResolvedValue({ status: 200, body: { texts } });
    api.setSiteTranslationText.mockResolvedValue({
      status: 200,
      body: { texts: [{ ...texts[0], text: 'More trees', manual: true }] },
    });
    const user = renderPanel();
    expect((await screen.findByRole('link', { name: /Ansehen/ })).getAttribute('href')).toBe(
      'https://grsites.de/anna/en'
    );
    await user.click(screen.getByRole('button', { name: /Texte korrigieren/ }));
    await user.type(await screen.findByLabelText('Mehr Bäume'), 's');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteTranslationText).toHaveBeenCalledWith({
      params: { id: 's1', language: 'en' },
      body: { key: 'k1', text: 'More trees' },
    });
  });

  it('releases the edited text in Leichter Sprache', async () => {
    api.getSiteLanguages.mockResolvedValue(
      reply({ versions: [version({ language: 'leichte-sprache', online: false })] })
    );
    api.getSiteEasyText.mockResolvedValue({
      status: 200,
      body: { draft: '# Anna', published: null },
    });
    api.setSiteEasyText.mockResolvedValue({
      status: 200,
      body: { draft: '# Anna B', published: '# Anna B' },
    });
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: /Text öffnen/ }));
    await user.type(await screen.findByLabelText('Text in Leichter Sprache'), ' B');
    await user.click(screen.getByRole('button', { name: 'Freischalten' }));
    expect(api.setSiteEasyText).toHaveBeenCalledWith({
      params: { id: 's1' },
      body: { text: '# Anna B', publish: true },
    });
  });

  it('switches the AI notice off, and offers it only with a translation', async () => {
    api.getSiteLanguages.mockResolvedValue(reply({ versions: [version({})] }));
    api.updateSiteLanguages.mockResolvedValue(reply({ versions: [version({})], notice: false }));
    const user = renderPanel();
    const notice = await screen.findByRole('switch', { name: 'KI-Hinweis anzeigen' });
    expect(notice.getAttribute('aria-checked')).toBe('true');
    await user.click(notice);
    expect(api.updateSiteLanguages).toHaveBeenCalledWith({
      params: { id: 's1' },
      body: { notice: false },
    });
    expect(notice.getAttribute('aria-checked')).toBe('false');
  });

  it('has no AI notice to switch for Leichte Sprache alone', async () => {
    api.getSiteLanguages.mockResolvedValue(
      reply({ versions: [version({ language: 'leichte-sprache' })] })
    );
    renderPanel();
    await screen.findByRole('button', { name: /Text öffnen/ });
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('asks before removing a version', async () => {
    api.getSiteLanguages.mockResolvedValue(reply({ versions: [version({})] }));
    api.deleteSiteLanguage.mockResolvedValue(reply({}));
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: /Englisch entfernen/ }));
    expect(api.deleteSiteLanguage).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Wirklich entfernen' }));
    expect(api.deleteSiteLanguage).toHaveBeenCalled();
  });
});
