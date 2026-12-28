import { type SiteFormat, type SiteListItem } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const hoisted = vi.hoisted(() => ({
  sites: { current: [] as unknown[] },
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => ({ sites: {} }) }));
vi.mock('../../../hooks/useSite', () => ({
  useSite: () => ({
    site: { id: 's1', subdomain: 'anna', last_published: null, legal: LEGAL },
    role: 'admin',
    publicOrigin: 'https://grsites.de',
    updateSite: vi.fn(),
    isUpdating: false,
  }),
  useSiteLocale: () => 'de-DE',
  useSiteList: () => ({ sites: hoisted.sites.current }),
  useSiteMutations: () => ({ togglePublish: vi.fn(), deleteSite: vi.fn() }),
}));
vi.mock('../legal/LegalPanel', () => ({ LegalPanel: () => <p>Impressum-Formular</p> }));
vi.mock('../common/ImageUpload', () => ({ ImageUpload: () => null }));
vi.mock('./DomainSettings', () => ({ DomainSettings: () => null }));
vi.mock('./ChatbotSettings', () => ({
  CHATBOT_VIEW_TITLE: { main: 'Chatbot' },
  ChatbotSettings: () => null,
}));
vi.mock('../../../hooks/useSiteChatbot', () => ({
  useSiteChatbot: () => ({ data: { chatbot: null }, available: true }),
}));
vi.mock('../../../hooks/useChatbots', () => ({ useChatbots: () => ({ available: true }) }));
vi.mock('../../../hooks/useSiteLanguages', () => ({
  useSiteLanguages: () => ({
    data: { enabled: false, versions: [] },
    update: vi.fn(),
    isBusy: false,
  }),
}));
vi.mock('../../../blog/blogApi', () => ({
  useSitePosts: () => ({ data: { posts: [] }, isError: false }),
}));
vi.mock('../../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
  useSitesSupport: () => null,
}));

const LEGAL = {
  name: 'Anna Beispiel',
  street: 'Privatweg 7',
  postal_code: '10115',
  city: 'Berlin',
  email: 'anna@example.org',
};

import { BASE_DRAFT } from '../../../draft/testDoc';
import { BlocksPanel } from '../../../editor/sidebar/BlocksPanel';
import { useMultiPage } from '../../../stores/editorPrefsStore';
import { useEditorStore } from '../../../stores/editorStore';
import { renderWithDraft } from '../../../test/renderWithDraft';

import { SettingsPanel } from './SettingsPanel';

const OTHER_SITE = '6f1c2b8e-3a5d-4f0a-9d11-2b7a4c9e1f20';

const card = (design: 'karte' | 'bild' | 'plakat', extra: object = {}) =>
  ({ kind: 'card', design, ...extra }) as SiteFormat;
const links = (design: 'klar' | 'plakat' | 'kacheln', extra: object = {}) =>
  ({ kind: 'links', design, ...extra }) as SiteFormat;

const setup = (format: SiteFormat) => renderWithDraft(<SettingsPanel />, { format });

const designs = () =>
  within(screen.getByRole('radiogroup', { name: 'Design' }))
    .getAllByRole('radio')
    .map((radio) => radio.closest('label')!.textContent);

const siteItem = (over: Partial<SiteListItem>) =>
  ({ role: 'editor', has_posts: true, is_published: true, ...over }) as SiteListItem;

describe('FormatSettings', () => {
  it('calls the page by its form, and its links links', async () => {
    setup(links('klar'));
    expect(screen.getByRole('button', { name: 'Linkseite löschen' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Linkseite' })).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Link hinzufügen' }).click());
    expect(await screen.findByRole('button', { name: 'Link 1' })).toBeInTheDocument();
    // No design draws a picture on a link.
    expect(screen.queryByText('Hintergrundbild')).toBeNull();
    expect(screen.queryByText(/Aktion|Website löschen/)).toBeNull();
  });

  beforeEach(() => {
    hoisted.sites.current = [];
    useEditorStore.setState({ focusedField: null, highlightedElement: null, sidebarTab: null });
  });

  it('offers only the designs of the own form', () => {
    const a = setup(card('karte'));
    expect(designs()).toEqual(['Karte', 'Bild', 'Plakat']);
    a.unmount();
    setup(links('klar'));
    expect(designs()).toEqual(['Klar', 'Plakat', 'Kacheln']);
  });

  it('keeps the whole card across a change of design and back', async () => {
    const format = card('karte', { intro: 'Hallo', address: 'Markt 1' });
    const { user, ydoc } = setup(format);
    await user.click(screen.getByRole('radio', { name: 'Plakat' }));
    expect(decodeSiteDraft(ydoc).format).toEqual({ ...format, design: 'plakat' });
    await user.click(screen.getByRole('radio', { name: 'Karte' }));
    expect(decodeSiteDraft(ydoc).format).toEqual(format);
  });

  it('keeps live, the source and the pages across Klar → Kacheln → Klar', async () => {
    const format = links('klar', { live: false, postsFrom: OTHER_SITE });
    const { user, ydoc } = setup(format);
    const pages = decodeSiteDraft(ydoc).pages;
    await user.click(screen.getByRole('radio', { name: 'Kacheln' }));
    await user.click(screen.getByRole('radio', { name: 'Klar' }));
    expect(decodeSiteDraft(ydoc).format).toEqual(format);
    expect(decodeSiteDraft(ydoc).pages).toEqual(pages);
  });

  it('counts a too long short text on Plakat without cutting it', () => {
    const intro = 'x'.repeat(95);
    const { ydoc } = setup(card('plakat', { intro }));
    const field = screen.getByRole('textbox', { name: 'Kurz über dich' });
    expect(field).toHaveValue(intro);
    expect(field).toHaveAccessibleDescription('95 von 80 Zeichen Beim Plakat höchstens 80 Zeichen');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(decodeSiteDraft(ydoc).format).toEqual(card('plakat', { intro }));
  });

  it('writes and removes the short text and the address, never from the Impressum', async () => {
    const { user, ydoc } = setup(card('karte'));
    const address = screen.getByRole('textbox', { name: 'Adresse' });
    expect(address).toHaveValue('');
    expect(address).toHaveAccessibleDescription('Steht öffentlich auf der Karte');
    await user.type(address, 'Markt 1');
    await user.type(screen.getByRole('textbox', { name: 'Kurz über dich' }), 'Hi');
    expect(decodeSiteDraft(ydoc).format).toEqual(
      card('karte', { intro: 'Hi', address: 'Markt 1' })
    );
    await user.clear(address);
    expect(decodeSiteDraft(ydoc).format).toEqual(card('karte', { intro: 'Hi' }));
  });

  it.each([
    [links('klar'), ['Sand', 'Eukalyptus', 'Tanne']],
    [links('plakat'), ['Sand', 'Grün', 'Nacht']],
  ])('names the colours of %o', (format, names) => {
    setup(format);
    const group = screen.getByRole('radiogroup', { name: 'Farben' });
    for (const name of names) {
      expect(within(group).getByRole('radio', { name })).toBeInTheDocument();
    }
  });

  it.each([links('kacheln'), card('karte')])('offers no colours for %o', (format) => {
    setup(format);
    expect(screen.queryByRole('radiogroup', { name: 'Farben' })).toBeNull();
  });

  it('leaves out what a form does not have', () => {
    setup(card('karte'));
    for (const name of ['Unterseiten', 'Blog', 'Sprachen', 'Ebenen']) {
      expect(screen.queryByRole('switch', { name })).toBeNull();
    }
    expect(screen.queryByRole('button', { name: /^Menü/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Chatbot/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Impressum/ })).toBeInTheDocument();
  });

  it('keeps the Chatbot on a link page', () => {
    setup(links('klar'));
    expect(screen.getByRole('button', { name: /^Chatbot/ })).toBeInTheDocument();
  });

  it('switches pages off for a form, whatever was chosen before', () => {
    let enabled: boolean | null = null;
    function Probe() {
      enabled = useMultiPage().enabled;
      return null;
    }
    renderWithDraft(<Probe />, {
      format: links('klar'),
      pages: [...BASE_DRAFT.pages, { id: 'p2', slug: 'x', title: 'X', blocks: [] }],
    });
    expect(enabled).toBe(false);
  });

  it('edits the data of a card, which the page itself cannot', async () => {
    const { user, ydoc } = setup(card('karte'));
    await user.clear(screen.getByRole('textbox', { name: 'Name' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Anna');
    await user.type(screen.getByRole('textbox', { name: 'Funktion' }), 'Rätin');
    await user.type(screen.getByRole('textbox', { name: 'Telefon' }), '030 1');
    await user.type(screen.getByRole('textbox', { name: 'E-Mail' }), 'a@b.de');
    expect(decodeSiteDraft(ydoc)).toMatchObject({
      site_title: 'Anna',
      tagline: 'Rätin',
      contact_phone: '030 1',
      contact_email: 'a@b.de',
    });
  });

  it('shows the field a publish issue or a click on the page asks for', () => {
    setup(card('plakat', { intro: 'x'.repeat(95) }));
    act(() => useEditorStore.getState().focusPath('settings', 'sections.format.intro'));
    expect(screen.getByRole('textbox', { name: 'Kurz über dich' })).toHaveFocus();
    act(() => useEditorStore.getState().focusPath('settings', 'contact_phone'));
    expect(screen.getByRole('textbox', { name: 'Telefon' })).toHaveFocus();
  });

  it('edits the links and themes of Klar in the settings', () => {
    renderWithDraft(<SettingsPanel />, {
      format: links('klar'),
      blocks: [
        { id: 'h', type: 'hero' },
        {
          id: 'a',
          type: 'actions',
          items: [{ id: 'i1', imageUrl: '', text: 'Spenden', link: '' }],
        },
        {
          id: 't',
          type: 'themes',
          items: [
            {
              id: 't1',
              imageUrl: '',
              title: 'Rad',
              content: { type: 'doc', content: [{ type: 'paragraph' }] },
            },
          ],
        },
      ],
    });
    expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Spenden');
    // The page draws a theme's words alone.
    expect(screen.queryByText('Bild')).toBeNull();
    act(() => useEditorStore.getState().focusInSettings('blocks.a.items.i1.text'));
    expect(screen.getByRole('textbox', { name: 'Text' })).toHaveFocus();
    expect(useEditorStore.getState()).toMatchObject({
      sidebarTab: 'einstellungen',
      selection: null,
    });
    expect(screen.getByRole('textbox', { name: 'Titel' })).toHaveValue('Rad');
    expect(screen.queryByRole('button', { name: 'Kontakt' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Baustein hinzufügen' })).toBeNull();
  });

  it('offers only links and themes as blocks of Klar, and none for a card', () => {
    const cards = () =>
      within(screen.getByRole('list', { name: 'Baustein hinzufügen' }))
        .getAllByRole('button')
        .map((button) => button.querySelector('span span')?.textContent);
    const a = renderWithDraft(<BlocksPanel selectedBlockId={null} onAdded={() => {}} />, {
      format: links('klar'),
    });
    expect(cards()).toEqual(['Themen', 'Aktionen']);
    a.unmount();
    renderWithDraft(<BlocksPanel selectedBlockId={null} onAdded={() => {}} />, {
      format: card('karte'),
    });
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('switches new articles off and picks their source among the sites one may use', async () => {
    hoisted.sites.current = [
      siteItem({ id: 's1', site_title: 'Diese' }),
      siteItem({ id: OTHER_SITE, site_title: 'Ortsverband', role: 'editor' }),
      siteItem({ id: 'v', site_title: 'Nur lesen', role: 'viewer' }),
      siteItem({ id: 'e', site_title: 'Ohne Artikel', has_posts: false }),
      siteItem({ id: 'o', site_title: 'Offline', is_published: false }),
    ];
    const { user, ydoc } = setup(links('klar'));
    const source = screen.getByRole('combobox', { name: 'Artikel aus' });
    expect(
      within(source)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['Diese Seite', 'Ortsverband']);
    await user.selectOptions(source, OTHER_SITE);
    expect(decodeSiteDraft(ydoc).format).toEqual(links('klar', { postsFrom: OTHER_SITE }));
    await user.selectOptions(source, '');
    expect(decodeSiteDraft(ydoc).format).toEqual(links('klar'));
    await user.click(screen.getByRole('switch', { name: 'Neue Artikel zeigen' }));
    expect(decodeSiteDraft(ydoc).format).toEqual(links('klar', { live: false }));
    expect(screen.queryByRole('combobox', { name: 'Artikel aus' })).toBeNull();
  });

  it('keeps a source one may not see, and names it as such', () => {
    setup(links('klar', { postsFrom: OTHER_SITE }));
    expect(screen.getByRole('combobox', { name: 'Artikel aus' })).toHaveValue(OTHER_SITE);
    expect(screen.getByRole('option', { name: 'Andere Website' })).toBeInTheDocument();
  });

  it('says that a chosen source is not published', () => {
    hoisted.sites.current = [
      siteItem({ id: OTHER_SITE, site_title: 'Ortsverband', is_published: false }),
    ];
    setup(links('klar', { postsFrom: OTHER_SITE }));
    const source = screen.getByRole('combobox', { name: 'Artikel aus' });
    expect(within(source).getByRole('option', { name: 'Ortsverband' })).toBeInTheDocument();
    expect(source).toHaveAccessibleDescription(/nicht veröffentlicht/);
  });

  it.each([
    ['klar', /nur die ersten zwei Links/],
    ['plakat', /nur der erste Link/],
  ] as const)('says how many links %s shows beside articles', (design, hint) => {
    setup(links(design));
    expect(screen.getByRole('switch', { name: 'Neue Artikel zeigen' })).toHaveAccessibleDescription(
      hint
    );
  });

  it.each(['klar', 'plakat', 'kacheln'] as const)('edits the channels %s shows', async (design) => {
    const { user, ydoc } = setup(links(design));
    await user.type(screen.getByRole('textbox', { name: 'Instagram' }), '@anna');
    expect(decodeSiteDraft(ydoc).social_links).toHaveProperty('instagram');
    await user.type(screen.getByRole('textbox', { name: 'Telefon' }), '030 1');
    await user.clear(screen.getByRole('textbox', { name: 'E-Mail' }));
    expect(decodeSiteDraft(ydoc)).toMatchObject({ contact_phone: '030 1', contact_email: '' });
  });

  it('offers no articles for Kacheln and cards', () => {
    setup(links('kacheln'));
    expect(screen.queryByRole('switch', { name: 'Neue Artikel zeigen' })).toBeNull();
  });

  it.each([links('klar'), card('plakat', { intro: 'x'.repeat(95) })])(
    'has no axe violations for %o',
    async (format) => {
      const { container } = setup(format);
      expect(await axe(container)).toHaveNoViolations();
    }
  );
});
