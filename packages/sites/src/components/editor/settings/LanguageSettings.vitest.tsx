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
  has_draft: false,
  draft_waiting: false,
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
      body: { draft: '# Anna', published: null, check: null },
    });
    api.setSiteEasyText.mockResolvedValue({
      status: 200,
      body: { draft: '# Anna B', published: '# Anna B', check: null },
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

  it('keeps a draft reachable after a failed rewrite and asks before replacing it', async () => {
    const failed = version({
      language: 'leichte-sprache',
      status: 'failed',
      online: false,
      has_draft: true,
    });
    api.getSiteLanguages.mockResolvedValue(reply({ versions: [failed] }));
    api.makeSiteLanguage.mockResolvedValue(reply({ versions: [failed] }, 202));
    const user = renderPanel();
    expect(await screen.findByRole('button', { name: /Text öffnen/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Neu erstellen' }));
    expect(api.makeSiteLanguage).not.toHaveBeenCalled();
    expect(screen.getByText(/ersetzt den Text, den du bearbeitet hast/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Neu erstellen' }));
    expect(api.makeSiteLanguage).toHaveBeenCalled();
  });

  it('says that a new draft waits while the old text is online', async () => {
    api.getSiteLanguages.mockResolvedValue(
      reply({
        versions: [version({ language: 'leichte-sprache', has_draft: true, draft_waiting: true })],
      })
    );
    renderPanel();
    expect(await screen.findByText(/Ein neuer Entwurf wartet auf dich/)).toBeTruthy();
  });

  it.each([
    ['unchecked', /ungeprüft/],
    ['open', /offene Punkte/],
  ])('warns about a draft whose check ended as %s', async (check, warning) => {
    api.getSiteLanguages.mockResolvedValue(
      reply({ versions: [version({ language: 'leichte-sprache', has_draft: true })] })
    );
    api.getSiteEasyText.mockResolvedValue({
      status: 200,
      body: { draft: '# Anna', published: null, check },
    });
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: /Text öffnen/ }));
    expect(await screen.findByText(warning)).toBeTruthy();
    expect(screen.queryByText(/geschrieben und geprüft/)).toBeNull();
  });

  it('shows a translation that arrived after the texts were first opened', async () => {
    api.getSiteLanguages.mockResolvedValue(reply({ versions: [version({})] }));
    const texts = (text: string | null) => ({
      status: 200,
      body: { texts: [{ key: 'k1', source: 'Mehr Bäume', text, manual: false }] },
    });
    api.getSiteTranslationTexts.mockResolvedValue(texts(null));
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: /Texte korrigieren/ }));
    await screen.findByLabelText('Mehr Bäume');
    api.getSiteTranslationTexts.mockResolvedValue(texts('More trees'));
    await user.click(screen.getByRole('button', { name: 'Alle Sprachen' }));
    await user.click(await screen.findByRole('button', { name: /Texte korrigieren/ }));
    expect(await screen.findByDisplayValue('More trees')).toBeTruthy();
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
