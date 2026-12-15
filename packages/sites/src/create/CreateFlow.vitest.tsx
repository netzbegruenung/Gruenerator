import { render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SiteGenerationError } from '../generation/siteGenerationStream';
import { SitesApiError } from '../utils/errorHandler';

const m = vi.hoisted(() => ({
  createSite: vi.fn(),
  getSiteByHandle: vi.fn(),
  checkSubdomain: vi.fn(),
  generate: vi.fn(),
  cancel: vi.fn(),
  toastError: vi.fn(),
  projects: [] as Array<{ id: string; name: string; isAdmin: boolean }>,
  isCreating: false,
  gen: {
    steps: [] as string[],
    current: null as string | null,
    isGenerating: false,
    isFlyer: false,
    draft: null as Record<string, unknown> | null,
  },
}));

vi.mock('../SitesContext', () => ({
  useAuth: () => ({ user: { display_name: 'Anna', email: 'a@b.de', locale: 'de-DE' } }),
  useSitesPaths: () => ({
    overview: '/sites',
    create: '/sites/erstellen',
    site: (handle: string) => `/sites/${handle}`,
  }),
}));
vi.mock('../hooks/useSite', () => ({
  useSiteList: () => ({ sites: [], limit: 25 }),
  useCreateSite: () => ({
    publicOrigin: 'https://grsites.de',
    createSite: m.createSite,
    isCreating: m.isCreating,
  }),
}));
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({
    sites: { getSiteByHandle: m.getSiteByHandle, checkSubdomain: m.checkSubdomain },
  }),
}));
vi.mock('../hooks/useSiteSharing', () => ({
  useSiteProjects: () => ({ data: m.projects }),
}));
vi.mock('../hooks/useSiteGeneration', () => ({
  useSiteGeneration: () => ({ generate: m.generate, cancel: m.cancel, ...m.gen }),
}));
vi.mock('../preview/SitePreviewFrame', () => ({
  SitePreviewFrame: ({ snapshot, title }: { snapshot: { site_title: string }; title: string }) => (
    <div role="document" aria-label={title}>
      {snapshot.site_title}
    </div>
  ),
}));
vi.mock('../hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: m.toastError }),
}));
vi.mock('../hooks/useHandleCheck', () => ({ useHandleCheck: () => 'available' }));
vi.mock('@gruenerator/shared/media-library', () => ({
  useMediaUpload: () => ({ upload: vi.fn(), isUploading: false }),
}));

import { CreateFlow } from './CreateFlow';

function Where() {
  const location = useLocation();
  return (
    <>
      <span data-testid="pfad">{location.pathname}</span>
      <span data-testid="zustand">{JSON.stringify(location.state)}</span>
    </>
  );
}

function render(ui: ReactElement) {
  return rtlRender(
    <MemoryRouter initialEntries={['/sites/erstellen']}>
      <Routes>
        <Route path="/sites/erstellen" element={ui} />
        <Route path="/sites/:handle" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

const SECTIONS = {
  pages: [
    {
      id: 'start',
      slug: '',
      title: '',
      blocks: [
        { id: 'hero', type: 'hero' as const },
        { id: 'kontakt', type: 'contact' as const, title: 'Kontakt' },
      ],
    },
  ],
};
/** The generated page as stored: the hero in the wizard's default layout, no blog. */
const STORED = {
  pages: [
    {
      ...SECTIONS.pages[0]!,
      blocks: [{ id: 'hero', type: 'hero', layout: 'portrait' }, SECTIONS.pages[0]!.blocks[1]],
    },
  ],
};
const generated = {
  site_title: 'Anna',
  tagline: 'Hallo',
  contact_email: 'a@b.de',
  sections: SECTIONS,
};

const ABOUT =
  'Ich bin Anna, Stadträtin in Musterstadt, und kandidiere für den Landtag. Klimaschutz!';

/** Tells about oneself, then takes the offered address, the portrait and no blog. */
async function converse(ui: ReactElement = <CreateFlow />, blog = 'Nein, ohne Blog') {
  const user = userEvent.setup();
  render(ui);
  await user.click(screen.getByLabelText('Über dich'));
  await user.paste(ABOUT);
  await user.click(screen.getByRole('button', { name: 'Absenden' }));
  await user.click(await screen.findByRole('button', { name: 'Passt' }));
  await user.click(await screen.findByRole('button', { name: 'Porträt' }));
  await user.click(await screen.findByRole('button', { name: blog }));
  return user;
}

describe('CreateFlow', () => {
  beforeEach(() => {
    m.createSite.mockReset().mockResolvedValue({ subdomain: 'anna' });
    m.getSiteByHandle.mockReset().mockResolvedValue({ status: 404, body: { error: 'x' } });
    m.checkSubdomain.mockReset().mockResolvedValue({ status: 200, body: { available: true } });
    m.generate.mockReset();
    m.cancel.mockReset();
    m.toastError.mockReset();
    m.projects = [];
    m.gen.steps = [];
    m.gen.current = null;
    m.gen.isGenerating = false;
    m.gen.isFlyer = false;
    m.gen.draft = null;
    m.isCreating = false;
  });

  it('creates the site after the last answer and offers the editor', async () => {
    m.generate.mockResolvedValue(generated);
    const user = await converse();
    await waitFor(() => expect(m.createSite).toHaveBeenCalledTimes(1));
    expect(m.generate).toHaveBeenCalledWith({ description: ABOUT }, 'a@b.de');
    expect(m.createSite).toHaveBeenCalledWith(
      expect.objectContaining({
        subdomain: 'anna',
        sections: STORED,
        site_title: 'Anna',
        contact_email: 'a@b.de',
      })
    );
    expect(
      await screen.findByText('Deine Seite ist fertig. Schreib mir einfach, was ich ändern soll.')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Im Editor öffnen' }));
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/anna');
  });

  it('hands a change request over to the editor chat', async () => {
    m.generate.mockResolvedValue(generated);
    const user = await converse();
    await screen.findByRole('button', { name: 'Im Editor öffnen' });
    await user.type(screen.getByLabelText('Nachricht'), 'Mach den Titel kürzer{Enter}');
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/anna');
    expect(screen.getByTestId('zustand')).toHaveTextContent(
      '"chatMessage":"Mach den Titel kürzer"'
    );
  });

  it('asks for more when the first answer is too short, and keeps both parts', async () => {
    m.generate.mockResolvedValue(generated);
    const user = userEvent.setup();
    render(<CreateFlow />);
    await user.type(screen.getByLabelText('Über dich'), 'Ich bin Anna.');
    await user.click(screen.getByRole('button', { name: 'Absenden' }));
    expect(await screen.findByText(/Erzähl mir noch etwas mehr/)).toBeInTheDocument();
    await user.type(
      screen.getByLabelText('Nachricht'),
      'Stadträtin in Musterstadt, für Klimaschutz und Wohnen.{Enter}'
    );
    await user.click(await screen.findByRole('button', { name: 'Passt' }));
    await user.click(await screen.findByRole('button', { name: 'Karte' }));
    await user.click(await screen.findByRole('button', { name: 'Ja, mit Blog' }));
    await waitFor(() =>
      expect(m.generate).toHaveBeenCalledWith(
        { description: 'Ich bin Anna.\nStadträtin in Musterstadt, für Klimaschutz und Wohnen.' },
        'a@b.de'
      )
    );
    await waitFor(() => expect(m.createSite).toHaveBeenCalled());
    const body = m.createSite.mock.calls[0]?.[0] as {
      sections: { pages: Array<{ blocks: Array<{ type: string; layout?: string }> }> };
    };
    const blocks = body.sections.pages[0]?.blocks ?? [];
    expect(blocks[0]).toMatchObject({ type: 'hero', layout: 'karte' });
    expect(blocks.map((b) => b.type)).toContain('posts');
  });

  it('checks a typed address and asks again while it is taken', async () => {
    m.generate.mockResolvedValue(generated);
    m.checkSubdomain
      .mockResolvedValueOnce({ status: 200, body: { available: false } })
      .mockResolvedValueOnce({ status: 200, body: { available: true } });
    const user = userEvent.setup();
    render(<CreateFlow />);
    await user.click(screen.getByLabelText('Über dich'));
    await user.paste(ABOUT);
    await user.click(screen.getByRole('button', { name: 'Absenden' }));
    await user.click(await screen.findByRole('button', { name: 'Andere Adresse' }));
    await user.type(screen.getByLabelText('Nachricht'), 'Anna Müller{Enter}');
    expect(await screen.findByText(/bereits vergeben/)).toBeInTheDocument();
    expect(m.checkSubdomain).toHaveBeenCalledWith({ query: { subdomain: 'anna-mueller' } });
    await user.type(screen.getByLabelText('Nachricht'), 'grsites.de/anna-landtag{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Vollbild' }));
    await user.click(await screen.findByRole('button', { name: 'Nein, ohne Blog' }));
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(
        expect.objectContaining({ subdomain: 'anna-landtag' })
      )
    );
  });

  it('asks about projects the person administers and creates the site in the chosen one', async () => {
    m.projects = [
      { id: 'g1', name: 'Kreisverband', isAdmin: true },
      { id: 'g2', name: 'Fraktion', isAdmin: false },
    ];
    m.generate.mockResolvedValue(generated);
    const user = userEvent.setup();
    render(<CreateFlow />);
    await user.click(screen.getByLabelText('Über dich'));
    await user.paste(ABOUT);
    await user.click(screen.getByRole('button', { name: 'Absenden' }));
    await user.click(await screen.findByRole('button', { name: 'Passt' }));
    expect(await screen.findByText('Für wen ist die Seite?')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fraktion' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kreisverband' }));
    await user.click(await screen.findByRole('button', { name: 'Porträt' }));
    await user.click(await screen.findByRole('button', { name: 'Nein, ohne Blog' }));
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(expect.objectContaining({ group_id: 'g1' }))
    );
  });

  it("suggests an address past the account's own ones", async () => {
    m.generate.mockResolvedValue(generated);
    await converse(<CreateFlow ownHandles={['anna', 'anna-2']} />);
    expect(within(screen.getByRole('log')).getByText('grsites.de/anna-3')).toBeInTheDocument();
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(expect.objectContaining({ subdomain: 'anna-3' }))
    );
  });

  it('creates the address it showed when the own sites load after the first render', async () => {
    m.generate.mockResolvedValue(generated);
    const user = userEvent.setup();
    const { rerender } = render(<CreateFlow />);
    rerender(
      <MemoryRouter initialEntries={['/sites/erstellen']}>
        <Routes>
          <Route path="/sites/erstellen" element={<CreateFlow ownHandles={['anna']} />} />
        </Routes>
      </MemoryRouter>
    );
    await user.click(screen.getByLabelText('Über dich'));
    await user.paste(ABOUT);
    await user.click(screen.getByRole('button', { name: 'Absenden' }));
    expect(await screen.findByText('grsites.de/anna-2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Passt' }));
    await user.click(await screen.findByRole('button', { name: 'Porträt' }));
    await user.click(await screen.findByRole('button', { name: 'Nein, ohne Blog' }));
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(expect.objectContaining({ subdomain: 'anna-2' }))
    );
  });

  it('shows a retryable error and runs again on retry', async () => {
    m.generate
      .mockRejectedValueOnce(new SiteGenerationError('Die Verbindung ist abgebrochen.', true))
      .mockResolvedValueOnce(generated);
    const user = await converse();
    expect(await screen.findByText('Die Verbindung ist abgebrochen.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Noch einmal versuchen' }));
    expect(m.generate).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(m.createSite).toHaveBeenCalledTimes(1));
  });

  it('retries a failed create with the same content instead of generating again', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ subdomain: 'anna' });
    const user = await converse();
    expect(await screen.findByText('Die Seite konnte nicht angelegt werden.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Noch einmal versuchen' }));
    await waitFor(() => expect(m.createSite).toHaveBeenCalledTimes(2));
    expect(m.createSite).toHaveBeenLastCalledWith(expect.objectContaining({ sections: STORED }));
    expect(m.generate).toHaveBeenCalledTimes(1);
  });

  it('offers no retry for a final error', async () => {
    m.generate.mockRejectedValue(new SiteGenerationError('Nicht lesbar.', false));
    await converse();
    expect(await screen.findByText('Nicht lesbar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Noch einmal versuchen' })).toBeNull();
  });

  it('shows no error toast for a consent 403', async () => {
    m.generate.mockRejectedValue(new SitesApiError(403, 'E', true));
    await converse();
    await waitFor(() => expect(m.generate).toHaveBeenCalled());
    expect(m.toastError).not.toHaveBeenCalled();
  });

  it('still toasts a plain 403', async () => {
    m.generate.mockRejectedValue(new SitesApiError(403, 'E'));
    await converse();
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith('Keine Berechtigung', expect.any(String))
    );
  });

  it('is done when an earlier attempt already stored the site', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockRejectedValue(new SitesApiError(400, 'Diese Adresse ist bereits vergeben'));
    m.getSiteByHandle.mockResolvedValue({ status: 200, body: {} });
    await converse();
    expect(await screen.findByRole('button', { name: 'Im Editor öffnen' })).toBeInTheDocument();
    expect(m.toastError).not.toHaveBeenCalled();
  });

  it('shows the server message when the address belongs to someone else', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockRejectedValue(new SitesApiError(400, 'Diese Adresse ist bereits vergeben'));
    await converse();
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith(
        'Eingabefehler',
        'Diese Adresse ist bereits vergeben'
      )
    );
    expect(screen.queryByRole('button', { name: 'Im Editor öffnen' })).toBeNull();
  });

  describe('while the page grows', () => {
    const forever = () => new Promise<never>(() => {});

    it('shows the page as far as it is written beside the conversation', async () => {
      m.generate.mockImplementation(forever);
      m.gen.isGenerating = true;
      m.gen.current = 'write';
      m.gen.draft = { hero: { heading: 'Lena Hoffmann' } };
      await converse();
      expect(screen.getByRole('document', { name: 'Deine Website entsteht' })).toHaveTextContent(
        'Lena Hoffmann'
      );
      expect(screen.getByText('Ich gestalte den Einstieg.')).toBeInTheDocument();
    });

    it('waits with the page until the name is written', async () => {
      m.generate.mockImplementation(forever);
      m.gen.isGenerating = true;
      m.gen.draft = { hero: { heading: '' } };
      await converse();
      expect(screen.queryByRole('document')).toBeNull();
      expect(screen.getByText('Ich richte deine Seite ein.')).toBeInTheDocument();
    });

    it('cancels and goes on when asked', async () => {
      m.generate.mockImplementation(forever);
      m.gen.isGenerating = true;
      const user = await converse();
      await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
      expect(m.cancel).toHaveBeenCalledTimes(1);
      await user.click(await screen.findByRole('button', { name: 'Weitermachen' }));
      expect(m.generate).toHaveBeenCalledTimes(2);
    });

    it('has nothing left to cancel while the site is stored', async () => {
      m.generate.mockImplementation(forever);
      m.isCreating = true;
      m.gen.draft = { hero: { heading: 'Lena Hoffmann' } };
      await converse();
      expect(screen.getByText('Ich lege deine Seite an.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Abbrechen' })).toBeNull();
    });
  });
});
