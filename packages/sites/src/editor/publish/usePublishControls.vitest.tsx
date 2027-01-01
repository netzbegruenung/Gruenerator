import {
  buildSiteSnapshot,
  siteDraftToSnapshotSource,
  type SiteLegalDraft,
} from '@gruenerator/contracts';
import { setSiteField } from '@gruenerator/contracts/site-ydoc';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const hoisted = vi.hoisted(() => ({
  togglePublish: vi.fn(),
  updateSite: vi.fn(),
  deleteSite: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
  publicOrigin: { current: 'https://grsites.de' as string | null },
}));

vi.mock('../../hooks/useSite', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSite: () => ({
    togglePublish: hoisted.togglePublish,
    updateSite: hoisted.updateSite,
    deleteSite: hoisted.deleteSite,
    publicOrigin: hoisted.publicOrigin.current,
  }),
  useSiteMutations: () => ({
    togglePublish: hoisted.togglePublish,
    deleteSite: hoisted.deleteSite,
  }),
}));
vi.mock('../../hooks/useToast', () => ({ useToast: () => hoisted.toast }));
vi.mock('../../SitesContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', locale: 'de-DE', display_name: 'Anna Profil', email: 'anna@profil.de' },
  }),
}));

import { BASE_DRAFT } from '../../draft/testDoc';
import { enqueueLegalSave, registerLegalFlusher } from '../../hooks/legalSaveGate';
import { SitePublishError, type SiteData } from '../../hooks/useSite';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { usePublishControls } from './usePublishControls';

const LEGAL: SiteLegalDraft = {
  name: 'Anna Beispiel',
  street: 'Musterweg 1',
  postal_code: '10115',
  city: 'Berlin',
  email: 'anna@example.org',
};

function fakeProvider(initial = 0) {
  const listeners = new Set<() => void>();
  const provider = {
    unsyncedChanges: initial,
    on: (_e: string, fn: () => void) => listeners.add(fn),
    off: (_e: string, fn: () => void) => listeners.delete(fn),
  };
  return {
    provider: provider as never,
    set(n: number) {
      provider.unsyncedChanges = n;
      act(() => listeners.forEach((fn) => fn()));
    },
  };
}

function snapshot() {
  const built = buildSiteSnapshot(siteDraftToSnapshotSource(BASE_DRAFT, LEGAL), 'de-DE');
  if (!built.ok) throw new Error('fixture invalid');
  return built.snapshot;
}

function site(over: Partial<SiteData> = {}): SiteData {
  return {
    id: 's1',
    subdomain: 'anna',
    is_published: false,
    legal: LEGAL,
    published_snapshot: null,
    ...over,
  } as SiteData;
}

const onPreview = vi.fn();
const ENTRIES = [{ key: 'preview', label: 'Vorschau', onSelect: onPreview }];

function Harness({ site: s, provider }: { site: SiteData; provider: never }) {
  return usePublishControls({ site: s, provider, entries: ENTRIES }).button;
}

function setup(
  s: SiteData,
  provider = fakeProvider().provider,
  draft: Parameters<typeof renderWithDraft>[1] = {}
) {
  return renderWithDraft(<Harness site={s} provider={provider} />, draft);
}

/** A missing name and a missing site title: more than the Impressum, so the issue list. */
const mixedIssues = () =>
  setup(site({ legal: { ...LEGAL, name: '' } }), fakeProvider().provider, { site_title: '' });

describe('usePublishControls', () => {
  beforeEach(() => {
    hoisted.togglePublish.mockReset().mockResolvedValue({});
    hoisted.updateSite.mockReset().mockResolvedValue({});
    hoisted.deleteSite.mockReset().mockResolvedValue(undefined);
    hoisted.toast.error.mockReset();
    hoisted.toast.success.mockReset();
    hoisted.publicOrigin.current = 'https://grsites.de';
    useEditorStore.setState({ focusedField: null, selection: null, sidebarTab: null });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await enqueueLegalSave('s1', () => Promise.resolve(true));
  });

  it.each([
    ['sections.format.intro', 'Kurz über dich'],
    ['contact_phone', 'Telefon'],
  ])('opens the settings for the issue at %s of a card', async (path, label) => {
    hoisted.togglePublish.mockRejectedValue(
      new SitePublishError('nein', [{ path, message: 'zu lang' }])
    );
    const { user } = setup(site(), fakeProvider().provider, {
      format: { kind: 'card', design: 'plakat' },
    });
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await user.click(await screen.findByRole('button', { name: `${label}: zu lang` }));
    expect(useEditorStore.getState()).toMatchObject({
      sidebarTab: 'einstellungen',
      focusedField: { panel: 'settings', path },
    });
  });

  it('labels the publish button for each state', () => {
    const a = setup(site());
    expect(screen.getByRole('button', { name: 'Veröffentlichen' })).toBeEnabled();
    a.unmount();

    const b = setup(site({ is_published: true, published_snapshot: snapshot() }));
    expect(screen.getByRole('button', { name: 'Veröffentlicht' })).toBeDisabled();
    b.unmount();

    const c = setup(site({ is_published: true, published_snapshot: snapshot() }));
    act(() => setSiteField(c.ydoc, 'site_title', 'Neuer Titel'));
    const button = screen.getByRole('button', { name: 'Veröffentlichen' });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('title', 'Änderungen veröffentlichen');
  });

  it('keeps the arrow usable while there is nothing to publish', async () => {
    onPreview.mockReset();
    const { user, container } = setup(site({ is_published: true, published_snapshot: snapshot() }));
    expect(await axe(container)).toHaveNoViolations();
    const arrow = screen.getByRole('button', { name: 'Weitere Aktionen' });
    await user.click(arrow);
    await user.click(await screen.findByRole('menuitem', { name: 'Vorschau' }));
    // A dialog it opens hands the focus back to the arrow.
    expect(onPreview).toHaveBeenCalledExactlyOnceWith(arrow);
    expect(hoisted.togglePublish).not.toHaveBeenCalled();
  });

  it('issues block publishing and list "Impressum: Name"', async () => {
    const { user } = mixedIssues();
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    expect(await screen.findByRole('button', { name: /Impressum: Name/ })).toBeInTheDocument();
    expect(hoisted.togglePublish).not.toHaveBeenCalled();
  });

  it('clicking an issue focuses legal.name', async () => {
    const { user } = mixedIssues();
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await user.click(await screen.findByRole('button', { name: /Impressum: Name/ }));
    expect(useEditorStore.getState().focusedField).toEqual({
      panel: 'legal',
      path: 'legal.name',
    });
    expect(screen.queryByRole('button', { name: /Impressum: Name/ })).toBeNull();
  });

  it('does not hand the focus back to the publish button after picking an issue', async () => {
    const { user } = mixedIssues();
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await user.click(await screen.findByRole('button', { name: /Impressum: Name/ }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Impressum: Name/ })).toBeNull()
    );
    expect(screen.getByRole('button', { name: 'Veröffentlichen' })).not.toHaveFocus();
  });

  describe('only the Impressum missing', () => {
    const onlyLegal = () =>
      setup(site({ legal: { name: '', email: '' }, last_published: null } as Partial<SiteData>));

    it('asks for it under the button, with name and e-mail from the profile', async () => {
      const { user } = onlyLegal();
      await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
      const form = await screen.findByRole('form', { name: 'Nur noch das Impressum' });
      expect(within(form).getByLabelText('Name')).toHaveValue('Anna Profil');
      expect(within(form).getByLabelText('E-Mail')).toHaveValue('anna@profil.de');
      expect(form).toHaveTextContent('aus deinem Grünerator-Profil übernommen');
      expect(form).toHaveTextContent('grsites.de/anna');
      expect(screen.queryByRole('button', { name: /Impressum: Name/ })).toBeNull();
    });

    it('names what is still missing and publishes nothing', async () => {
      const { user } = onlyLegal();
      await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
      await user.click(
        await screen.findByRole('button', { name: 'Übernehmen und veröffentlichen' })
      );
      expect(screen.getByLabelText('Straße und Hausnummer')).toBeInvalid();
      expect(screen.getByText('Straße fehlt')).toBeInTheDocument();
      expect(hoisted.updateSite).not.toHaveBeenCalled();
      expect(hoisted.togglePublish).not.toHaveBeenCalled();
    });

    it('saves the Impressum, then publishes', async () => {
      const { user } = onlyLegal();
      await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
      await user.type(await screen.findByLabelText('Straße und Hausnummer'), 'Musterweg 1');
      await user.type(screen.getByLabelText('Postleitzahl'), '10115');
      await user.type(screen.getByLabelText('Ort'), 'Berlin');
      await user.click(screen.getByRole('button', { name: 'Übernehmen und veröffentlichen' }));
      await waitFor(() =>
        expect(hoisted.togglePublish).toHaveBeenCalledWith({ id: 's1', publish: true })
      );
      expect(hoisted.updateSite).toHaveBeenCalledWith({
        id: 's1',
        data: {
          legal: {
            name: 'Anna Profil',
            email: 'anna@profil.de',
            street: 'Musterweg 1',
            postal_code: '10115',
            city: 'Berlin',
          },
        },
      });
    });
  });

  it('leaves the button to the app bar and publishes through its primary action', async () => {
    function NativeHarness({ s: current }: { s: SiteData }) {
      const { button, primary } = usePublishControls({
        site: current,
        provider: fakeProvider().provider,
        entries: ENTRIES,
        native: true,
      });
      return (
        <>
          {button}
          <button type="button" onClick={primary.run}>
            App: {primary.label}
          </button>
        </>
      );
    }
    const { user } = renderWithDraft(<NativeHarness s={site()} />);
    expect(screen.queryByRole('button', { name: 'Veröffentlichen' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'App: Veröffentlichen' }));
    await waitFor(() =>
      expect(hoisted.togglePublish).toHaveBeenCalledWith({ id: 's1', publish: true })
    );
  });

  it('publish waits for sync before calling the API', async () => {
    const p = fakeProvider(2);
    const { user } = setup(site(), p.provider);
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(hoisted.togglePublish).not.toHaveBeenCalled();
    p.set(0);
    await waitFor(() =>
      expect(hoisted.togglePublish).toHaveBeenCalledWith({ id: 's1', publish: true })
    );
  });

  it('refuses after the sync timeout and says so', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const p = fakeProvider(1);
    const { user } = setup(site(), p.provider);
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(hoisted.toast.error).toHaveBeenCalledWith(
      'Noch nicht alles gespeichert. Prüfe deine Verbindung und versuche es noch einmal.'
    );
    expect(hoisted.togglePublish).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Veröffentlichen' })).toBeEnabled();
  });

  it('waits for a pending Impressum save before publishing', async () => {
    let finish: (ok: boolean) => void = () => {};
    const unregister = registerLegalFlusher(() => {
      void enqueueLegalSave('s1', () => new Promise<boolean>((resolve) => (finish = resolve)));
    });
    const { user } = setup(site());
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await new Promise((r) => setTimeout(r, 30));
    expect(hoisted.togglePublish).not.toHaveBeenCalled();
    finish(true);
    await waitFor(() => expect(hoisted.togglePublish).toHaveBeenCalled());
    unregister();
  });

  it('does not publish when the Impressum save failed', async () => {
    const unregister = registerLegalFlusher(() => {
      void enqueueLegalSave('s1', () => Promise.resolve(false));
    });
    const { user } = setup(site());
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalled());
    expect(hoisted.togglePublish).not.toHaveBeenCalled();
    unregister();
  });

  it('lists the issues of a server 422 and focuses a field from them', async () => {
    hoisted.togglePublish.mockRejectedValue(
      new SitePublishError('Veröffentlichen nicht möglich', [
        { path: 'legal.city', message: 'Ort fehlt' },
      ])
    );
    const { user } = setup(site());
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await user.click(await screen.findByRole('button', { name: 'Impressum: Ort: Ort fehlt' }));
    expect(useEditorStore.getState().focusedField).toEqual({
      panel: 'legal',
      path: 'legal.city',
    });
  });

  it('jumps from an issue in a card to its block and opens the form', async () => {
    const tile = (id: string, link: string) => ({ id, text: 'Los', link, imageUrl: '' });
    const blocks = [
      { id: 'hero', type: 'hero' as const },
      { id: 'ac1', type: 'actions' as const, items: [tile('a', '#kontakt')] },
      { id: 'ac2', type: 'actions' as const, items: [tile('b', '#a'), tile('c', 'javascript:x')] },
    ];
    hoisted.togglePublish.mockRejectedValue(
      new SitePublishError('Veröffentlichen nicht möglich', [
        { path: 'blocks.ac2.items.c.link', message: 'Link muss mit https:// beginnen' },
      ])
    );
    const { user } = renderWithDraft(<Harness site={site()} provider={fakeProvider().provider} />, {
      blocks,
    });
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await user.click(
      await screen.findByRole('button', {
        name: 'Aktionen 2, Kachel 2: Link: Link muss mit https:// beginnen',
      })
    );
    expect(useEditorStore.getState()).toMatchObject({
      selection: { blockId: 'ac2', itemId: 'c' },
      elementPanel: 'details',
      focusedField: { panel: 'ac2', path: 'blocks.ac2.items.c.link' },
    });
  });

  it('jumps from an issue on a page path to that page and its settings', async () => {
    hoisted.togglePublish.mockRejectedValue(
      new SitePublishError('Veröffentlichen nicht möglich', [
        { path: 'pages.p2.slug', message: 'Pfad fehlt' },
      ])
    );
    const { user } = renderWithDraft(<Harness site={site()} provider={fakeProvider().provider} />, {
      pages: [
        ...BASE_DRAFT.pages,
        { id: 'p2', slug: 'ueber-mich', title: 'Über mich', blocks: [] },
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await user.click(
      await screen.findByRole('button', { name: 'Unterseite „Über mich“: Pfad: Pfad fehlt' })
    );
    expect(useEditorStore.getState()).toMatchObject({
      pageId: 'p2',
      sidebarTab: null,
      dockMenu: 'pages',
      focusedField: { panel: 'page', path: 'pages.p2.slug' },
    });
  });

  it('shows the 503 message and publishes nothing else', async () => {
    const { SitesApiError } = await import('../../utils/errorHandler');
    hoisted.togglePublish.mockRejectedValue(
      new SitesApiError(503, 'Der Entwurf konnte nicht gelesen werden')
    );
    const { user } = setup(site());
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    await waitFor(() =>
      expect(hoisted.toast.error).toHaveBeenCalledWith(
        'Veröffentlichen gerade nicht möglich',
        'Der Entwurf konnte nicht gelesen werden'
      )
    );
  });

  it('double click publishes once', async () => {
    let finish: () => void = () => {};
    hoisted.togglePublish.mockReturnValue(new Promise<void>((r) => (finish = r)));
    const { ydoc } = setup(site({ is_published: true, published_snapshot: snapshot() }));
    act(() => setSiteField(ydoc, 'site_title', 'Neuer Titel'));
    // Same tick, before React re-renders: only the ref guard can stop the second click.
    const button = screen.getByRole('button', { name: 'Veröffentlichen' });
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(hoisted.togglePublish).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    expect(hoisted.togglePublish).toHaveBeenCalledTimes(1);
  });

  it('asks for the Impressum in the dialog when there is none at all', async () => {
    const { user } = setup(site({ legal: null }));
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    expect(await screen.findByRole('form', { name: 'Nur noch das Impressum' })).toBeInTheDocument();
  });

  it('labels a whole-Impressum issue from the server in German', async () => {
    hoisted.togglePublish.mockRejectedValue(
      new SitePublishError('Veröffentlichen nicht möglich', [
        { path: 'legal', message: 'Impressumsangaben fehlen' },
      ])
    );
    const { user } = setup(site());
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    expect(await screen.findByRole('button', { name: /^Impressum: / })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Das fehlt noch/ })).toBeInTheDocument();
  });
});
