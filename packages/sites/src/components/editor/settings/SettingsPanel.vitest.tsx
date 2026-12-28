import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  site: { current: {} as Record<string, unknown> },
  updateSite: vi.fn(),
  check: vi.fn(),
  role: { current: 'admin' as 'admin' | 'editor' },
  openSupport: { current: null as (() => void) | null },
  chatbotAvailable: { current: false },
  languages: { current: { enabled: false, versions: [] as unknown[] } },
  updateLanguages: vi.fn(),
  posts: { current: [] as unknown[] },
  togglePublish: vi.fn(),
  deleteSite: vi.fn(),
}));

vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ sites: { checkSubdomain: hoisted.check } }),
}));
vi.mock('../../../hooks/useSite', () => ({
  SITES_QUERY_KEY: ['sites'],
  useSite: () => ({
    site: hoisted.site.current,
    role: hoisted.role.current,
    publicOrigin: 'https://grsites.de',
    updateSite: hoisted.updateSite,
    isUpdating: false,
  }),
  useSiteLocale: () => 'de-DE',
  useSiteMutations: () => ({
    togglePublish: hoisted.togglePublish,
    deleteSite: hoisted.deleteSite,
  }),
}));
// The Impressum form has its own tests (LegalPanel.vitest.tsx).
vi.mock('../legal/LegalPanel', () => ({
  LegalPanel: () => <p>Impressum-Formular</p>,
}));
vi.mock('./DomainSettings', () => ({ DomainSettings: () => null }));
// The Chatbot form has its own tests (ChatbotSettings.vitest.tsx).
vi.mock('./ChatbotSettings', () => ({
  CHATBOT_VIEW_TITLE: { main: 'Chatbot' },
  ChatbotSettings: () => <p>Chatbot-Formular</p>,
}));
vi.mock('../../../hooks/useSiteChatbot', () => ({
  useSiteChatbot: () => ({
    data: hoisted.chatbotAvailable.current ? { chatbot: null } : null,
    available: hoisted.chatbotAvailable.current,
  }),
}));
vi.mock('../../../hooks/useSiteLanguages', () => ({
  useSiteLanguages: () => ({
    data: hoisted.languages.current,
    update: hoisted.updateLanguages,
    isBusy: false,
  }),
}));
// One live article puts „Blog“ into the header menu, and so into the panel.
vi.mock('../../../blog/blogApi', () => ({
  useLatestPostsPreview: () => [{ slug: 'a' }],
  useSitePosts: () => ({ data: { posts: hoisted.posts.current }, isError: false }),
}));
vi.mock('../../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
  useSitesSupport: () => hoisted.openSupport.current,
}));

import { BASE_DRAFT } from '../../../draft/testDoc';
import { useEditorPrefs } from '../../../stores/editorPrefsStore';
import { useEditorStore } from '../../../stores/editorStore';
import { renderWithDraft } from '../../../test/renderWithDraft';

import { SettingsPanel } from './SettingsPanel';

describe('SettingsPanel', () => {
  beforeEach(() => {
    hoisted.updateSite.mockReset().mockResolvedValue({});
    hoisted.check.mockReset().mockResolvedValue({ status: 200, body: { available: true } });
    hoisted.site.current = { id: 's1', subdomain: 'anna', last_published: null, legal: null };
    hoisted.role.current = 'admin';
    hoisted.openSupport.current = null;
    hoisted.chatbotAvailable.current = false;
    hoisted.languages.current = { enabled: false, versions: [] };
    hoisted.updateLanguages.mockReset().mockResolvedValue({});
    useEditorStore.setState({ focusedField: null });
    useEditorPrefs.setState({ multiPage: false, layers: false, blog: false });
    hoisted.posts.current = [];
    hoisted.togglePublish.mockReset().mockResolvedValue({});
    hoisted.deleteSite.mockReset().mockResolvedValue(undefined);
  });

  const openAddress = async (user: ReturnType<typeof renderWithDraft>['user']) =>
    user.click(screen.getByRole('button', { name: /^Adresse/ }));

  it('lists Farben and Website, with the address and a missing Impressum', () => {
    renderWithDraft(<SettingsPanel />);
    expect(screen.getByRole('heading', { name: 'Farben' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Website' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Adresse/ })).toHaveTextContent('grsites.de/anna');
    expect(screen.getByRole('button', { name: /^Impressum/ })).toHaveTextContent('Fehlt');
    expect(screen.queryByRole('heading', { name: 'Hilfe' })).toBeNull();
  });

  it('shows „Chatbot“ only while Chatbots are open to the person', async () => {
    renderWithDraft(<SettingsPanel />);
    expect(screen.queryByRole('button', { name: /^Chatbot/ })).toBeNull();
  });

  it('opens the Chatbot settings from its row', async () => {
    hoisted.chatbotAvailable.current = true;
    const { user } = renderWithDraft(<SettingsPanel />);
    await user.click(screen.getByRole('button', { name: /^Chatbot/ }));
    expect(screen.getByText('Chatbot-Formular')).toBeInTheDocument();
  });

  it('switches languages on', async () => {
    const { user } = renderWithDraft(<SettingsPanel />);
    const languages = screen.getByRole('switch', { name: 'Sprachen' });
    expect(languages).not.toBeChecked();
    await user.click(languages);
    expect(hoisted.updateLanguages).toHaveBeenCalledWith({ enabled: true });
  });

  it('keeps „Blog“ off until switched on, and locks it on while there are articles', async () => {
    const { user, unmount } = renderWithDraft(<SettingsPanel />);
    const blog = screen.getByRole('switch', { name: 'Blog' });
    expect(blog).not.toBeChecked();
    await user.click(blog);
    expect(useEditorPrefs.getState().blog).toBe(true);
    unmount();

    useEditorPrefs.setState({ blog: false });
    hoisted.posts.current = [{ id: 'a1' }];
    renderWithDraft(<SettingsPanel />);
    expect(screen.getByRole('switch', { name: 'Blog' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Blog' })).toBeDisabled();
  });

  it('takes the site offline only after the confirmation', async () => {
    hoisted.site.current = { ...hoisted.site.current, is_published: true };
    const { user } = renderWithDraft(<SettingsPanel />);
    await user.click(screen.getByRole('button', { name: 'Offline nehmen' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Website offline nehmen?' });
    expect(hoisted.togglePublish).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Offline nehmen' }));
    expect(hoisted.togglePublish).toHaveBeenCalledWith({ id: 's1', publish: false });
  });

  it('deletes only after the confirmation, and hands focus back on cancel', async () => {
    const { user } = renderWithDraft(<SettingsPanel />);
    expect(screen.queryByRole('button', { name: 'Offline nehmen' })).toBeNull();
    const remove = screen.getByRole('button', { name: 'Website löschen' });
    await user.click(remove);
    const dialog = await screen.findByRole('alertdialog', { name: 'Website löschen?' });
    expect(dialog).toHaveTextContent(
      'Die Website ist sofort offline und liegt 30 Tage im Papierkorb.'
    );
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    expect(hoisted.deleteSite).not.toHaveBeenCalled();
    expect(remove).toHaveFocus();
    await user.click(remove);
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Löschen' })
    );
    expect(hoisted.deleteSite).toHaveBeenCalledWith('s1');
  });

  it('keeps „Unterseiten“ off for a one-pager until switched on', async () => {
    const { user } = renderWithDraft(<SettingsPanel />);
    const multiPage = screen.getByRole('switch', { name: 'Unterseiten' });
    expect(multiPage).not.toBeChecked();
    await user.click(multiPage);
    expect(multiPage).toBeChecked();
    expect(useEditorPrefs.getState().multiPage).toBe(true);
  });

  it('keeps „Ebenen“ off until switched on', async () => {
    const { user } = renderWithDraft(<SettingsPanel />);
    const layers = screen.getByRole('switch', { name: 'Ebenen' });
    expect(layers).not.toBeChecked();
    expect(layers).toHaveAccessibleDescription('Reihenfolge der Bausteine über der Vorschau');
    await user.click(layers);
    expect(layers).toBeChecked();
    expect(useEditorPrefs.getState().layers).toBe(true);
  });

  it('locks „Unterseiten“ on while the site has subpages', () => {
    renderWithDraft(<SettingsPanel />, {
      pages: [...BASE_DRAFT.pages, { id: 'p2', slug: 'themen', title: 'Themen', blocks: [] }],
    });
    const multiPage = screen.getByRole('switch', { name: 'Unterseiten' });
    expect(multiPage).toBeChecked();
    expect(multiPage).toBeDisabled();
    expect(multiPage).toHaveAccessibleDescription('Bleibt an, solange es Unterseiten gibt');
  });

  it('opens a subview and leads back to the list', async () => {
    const { user } = renderWithDraft(<SettingsPanel />);
    await user.click(screen.getByRole('button', { name: /^Impressum/ }));
    expect(screen.getByRole('region', { name: 'Impressum' })).toBeInTheDocument();
    expect(useEditorStore.getState().settingsTitle).toBe('Impressum');
    expect(screen.getByText('Impressum-Formular')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
    expect(screen.getByRole('heading', { name: 'Farben' })).toBeInTheDocument();
  });

  it('shows an editor no Website group, and Support when the host hands it in', async () => {
    hoisted.role.current = 'editor';
    const openSupport = vi.fn();
    hoisted.openSupport.current = openSupport;
    const { user } = renderWithDraft(<SettingsPanel />);
    expect(screen.queryByRole('heading', { name: 'Website' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Website löschen' })).toBeNull();
    expect(screen.getByText('Veröffentlichen können nur Admins.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Support/ }));
    expect(openSupport).toHaveBeenCalledOnce();
  });

  it('opens the Impressum when a publish issue points there', () => {
    renderWithDraft(<SettingsPanel />);
    act(() => useEditorStore.getState().focusPath('legal', 'legal.name'));
    expect(screen.getByText('Impressum-Formular')).toBeInTheDocument();
  });

  it('renames and hides menu entries and switches off the contact highlight', async () => {
    const { user, ydoc } = renderWithDraft(<SettingsPanel />);
    await user.click(screen.getByRole('button', { name: /^Menü/ }));
    expect(screen.getByRole('region', { name: 'Menü' })).toBeInTheDocument();
    expect(useEditorStore.getState().settingsTitle).toBe('Menü');
    await user.type(screen.getByRole('textbox', { name: /„Themen“/ }), 'Schwerpunkte');
    await user.click(screen.getByRole('switch', { name: /„Mitmachen“ im Menü/ }));
    await user.click(screen.getByRole('switch', { name: 'Kontakt hervorheben' }));
    expect(decodeSiteDraft(ydoc).nav).toEqual({
      labels: { themes: 'Schwerpunkte' },
      hidden: ['actions'],
      contactHighlight: false,
    });
  });

  it('opens the menu when the canvas asks for it, also for an editor', () => {
    hoisted.role.current = 'editor';
    renderWithDraft(<SettingsPanel />);
    act(() => useEditorStore.getState().focusPath('settings', 'nav'));
    expect(screen.getByRole('region', { name: 'Menü' })).toBeInTheDocument();
    expect(useEditorStore.getState().settingsTitle).toBe('Menü');
  });

  it('applies a new, free address with updateSite({ subdomain })', async () => {
    const { user } = renderWithDraft(<SettingsPanel />);
    await openAddress(user);
    const apply = screen.getByRole('button', { name: 'Adresse übernehmen' });
    expect(apply).toBeDisabled();
    const input = screen.getByRole('textbox', { name: 'Adresse' });
    await user.clear(input);
    await user.type(input, 'berta');
    expect(await screen.findByText('Diese Adresse ist frei')).toBeInTheDocument();
    await user.click(apply);
    expect(hoisted.updateSite).toHaveBeenCalledWith({ id: 's1', data: { subdomain: 'berta' } });
  });

  it('keeps "Adresse übernehmen" off for a taken address', async () => {
    hoisted.check.mockResolvedValue({ status: 200, body: { available: false } });
    const { user } = renderWithDraft(<SettingsPanel />);
    await openAddress(user);
    const input = screen.getByRole('textbox', { name: 'Adresse' });
    await user.clear(input);
    await user.type(input, 'berta');
    expect(await screen.findByText('Diese Adresse ist bereits vergeben')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adresse übernehmen' })).toBeDisabled();
  });

  it('is read-only without a button once the site has been published', async () => {
    hoisted.site.current = {
      id: 's1',
      subdomain: 'anna',
      last_published: '2026-11-01T10:00:00Z',
      legal: null,
    };
    const { user } = renderWithDraft(<SettingsPanel />);
    expect(screen.getByRole('button', { name: /^Adresse/ })).toHaveTextContent('Steht fest');
    await openAddress(user);
    expect(screen.getByRole('textbox', { name: 'Adresse' })).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Adresse' })).toHaveValue('anna');
    expect(screen.queryByRole('button', { name: 'Adresse übernehmen' })).toBeNull();
    expect(
      screen.getByText('Die Adresse lässt sich nach dem ersten Veröffentlichen nicht mehr ändern.')
    ).toBeInTheDocument();
  });
});
