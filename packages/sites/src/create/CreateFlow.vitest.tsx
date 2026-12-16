import { render as rtlRender, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SiteGenerationError } from '../generation/siteGenerationStream';
import { SitesApiError } from '../utils/errorHandler';

const m = vi.hoisted(() => ({
  createSite: vi.fn(),
  getSiteByHandle: vi.fn(),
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
  getContractsClient: () => ({ sites: { getSiteByHandle: m.getSiteByHandle } }),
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
vi.mock('../components/CreateSiteScreen', () => ({
  CreateSiteScreen: (p: {
    subdomain: string;
    onSubdomainChange: (v: string) => void;
    description: string;
    onDescriptionChange: (v: string) => void;
    onGenerate: () => void;
    projects?: Array<{ id: string; name: string }>;
    onProjectChange?: (id: string) => void;
  }) => (
    <div>
      {p.projects?.map((project) => (
        <button key={project.id} onClick={() => p.onProjectChange?.(project.id)}>
          {project.name}
        </button>
      ))}
      <input
        aria-label="Adresse"
        value={p.subdomain}
        onChange={(e) => p.onSubdomainChange(e.target.value)}
      />
      <textarea
        aria-label="Beschreibung"
        value={p.description}
        onChange={(e) => p.onDescriptionChange(e.target.value)}
      />
      <button onClick={p.onGenerate}>Generieren</button>
    </div>
  ),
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

async function fillAndGenerate() {
  const user = userEvent.setup();
  render(<CreateFlow />);
  await user.click(screen.getByLabelText('Beschreibung'));
  await user.paste('x'.repeat(80));
  await user.click(screen.getByRole('button', { name: 'Generieren' }));
  return user;
}

describe('CreateFlow', () => {
  beforeEach(() => {
    m.createSite.mockReset().mockResolvedValue({ subdomain: 'anna' });
    m.getSiteByHandle.mockReset().mockResolvedValue({ status: 404, body: { error: 'x' } });
    m.generate.mockReset();
    m.toastError.mockReset();
    m.projects = [];
    m.gen.steps = [];
    m.gen.current = null;
    m.gen.isGenerating = false;
    m.gen.isFlyer = false;
    m.gen.draft = null;
    m.isCreating = false;
  });

  it('creates the site right after generating, without a review step', async () => {
    m.generate.mockResolvedValue(generated);
    await fillAndGenerate();
    await waitFor(() => expect(m.createSite).toHaveBeenCalledTimes(1));
    expect(m.createSite).toHaveBeenCalledWith(
      expect.objectContaining({
        sections: STORED,
        site_title: 'Anna',
        contact_email: 'a@b.de',
      })
    );
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/anna');
  });

  it('retries a failed create with the address as it is now, without regenerating', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockRejectedValueOnce(new SitesApiError(400, 'vergeben'));
    const user = await fillAndGenerate();
    const retry = await screen.findByRole('button', { name: 'Noch einmal versuchen' });
    await user.clear(screen.getByLabelText('Adresse'));
    await user.type(screen.getByLabelText('Adresse'), 'anna-neu');
    await user.click(retry);
    await waitFor(() => expect(m.createSite).toHaveBeenCalledTimes(2));
    expect(m.createSite).toHaveBeenLastCalledWith(
      expect.objectContaining({ subdomain: 'anna-neu', site_title: 'Anna' })
    );
    expect(m.generate).toHaveBeenCalledTimes(1);
  });

  it('offers only projects the person administers and creates the site in the chosen one', async () => {
    m.projects = [
      { id: 'g1', name: 'Kreisverband', isAdmin: true },
      { id: 'g2', name: 'Fraktion', isAdmin: false },
    ];
    m.generate.mockResolvedValue(generated);
    const user = userEvent.setup();
    render(<CreateFlow />);
    expect(screen.queryByRole('button', { name: 'Fraktion' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kreisverband' }));
    await user.click(screen.getByLabelText('Beschreibung'));
    await user.paste('x'.repeat(80));
    await user.click(screen.getByRole('button', { name: 'Generieren' }));
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(expect.objectContaining({ group_id: 'g1' }))
    );
  });

  it("suggests an address past the account's own ones", async () => {
    m.generate.mockResolvedValue(generated);
    const user = userEvent.setup();
    render(<CreateFlow ownHandles={['anna', 'anna-2']} />);
    await user.click(screen.getByLabelText('Beschreibung'));
    await user.paste('x'.repeat(80));
    await user.click(screen.getByRole('button', { name: 'Generieren' }));
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(expect.objectContaining({ subdomain: 'anna-3' }))
    );
  });

  it('shows the flyer message while a flyer runs', () => {
    m.gen.isGenerating = true;
    m.gen.isFlyer = true;
    m.gen.steps = ['extract', 'analyze'];
    m.gen.current = 'extract';
    render(<CreateFlow />);
    expect(screen.getByRole('region', { name: 'Flyer wird analysiert …' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Text wird aus dem Flyer gelesen');
  });

  it('cancels the running generation', async () => {
    m.gen.isGenerating = true;
    m.gen.steps = ['write'];
    m.gen.current = 'write';
    render(<CreateFlow />);
    await userEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(m.cancel).toHaveBeenCalledTimes(1);
  });

  it('shows a retryable error and runs again on retry', async () => {
    m.generate
      .mockRejectedValueOnce(new SiteGenerationError('Die Verbindung ist abgebrochen.', true))
      .mockResolvedValueOnce(generated);
    const user = await fillAndGenerate();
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
    const user = await fillAndGenerate();
    expect(await screen.findByText('Die Seite konnte nicht angelegt werden.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Noch einmal versuchen' }));
    await waitFor(() => expect(m.createSite).toHaveBeenCalledTimes(2));
    expect(m.createSite).toHaveBeenLastCalledWith(expect.objectContaining({ sections: STORED }));
    expect(m.generate).toHaveBeenCalledTimes(1);
  });

  it('offers no retry for a final error', async () => {
    m.generate.mockRejectedValue(new SiteGenerationError('Nicht lesbar.', false));
    await fillAndGenerate();
    expect(await screen.findByText('Nicht lesbar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Noch einmal versuchen' })).toBeNull();
  });

  it('shows no error toast for a consent 403', async () => {
    m.generate.mockRejectedValue(new SitesApiError(403, 'E', true));
    await fillAndGenerate();
    await waitFor(() => expect(m.generate).toHaveBeenCalled());
    expect(m.toastError).not.toHaveBeenCalled();
  });

  it('still toasts a plain 403', async () => {
    m.generate.mockRejectedValue(new SitesApiError(403, 'E'));
    await fillAndGenerate();
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith('Keine Berechtigung', expect.any(String))
    );
  });

  it('opens the editor when an earlier attempt already stored the site', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockRejectedValue(new SitesApiError(400, 'Diese Adresse ist bereits vergeben'));
    m.getSiteByHandle.mockResolvedValue({ status: 200, body: {} });
    await fillAndGenerate();
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/anna');
    expect(m.toastError).not.toHaveBeenCalled();
  });

  it('shows the server message when the address belongs to someone else', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockRejectedValue(new SitesApiError(400, 'Diese Adresse ist bereits vergeben'));
    await fillAndGenerate();
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith(
        'Eingabefehler',
        'Diese Adresse ist bereits vergeben'
      )
    );
    expect(screen.queryByTestId('pfad')).toBeNull();
  });

  it('names the limit when the account is full', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockRejectedValue(new SitesApiError(409, 'Du hast bereits 25 Websites.'));
    await fillAndGenerate();
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith('Fehler', 'Du hast bereits 25 Websites.')
    );
    expect(m.getSiteByHandle).not.toHaveBeenCalled();
  });

  describe('live build', () => {
    it('shows the page as far as it is written instead of the progress card', () => {
      m.gen.isGenerating = true;
      m.gen.steps = ['write', 'images'];
      m.gen.current = 'write';
      m.gen.draft = { hero: { heading: 'Lena Hoffmann' } };
      render(<CreateFlow />);
      expect(screen.getByRole('document', { name: 'Deine Website entsteht' })).toHaveTextContent(
        'Lena Hoffmann'
      );
      expect(screen.queryByRole('region', { name: 'KI generiert deine Seite …' })).toBeNull();
      expect(screen.getByText('Texte werden geschrieben …')).toBeInTheDocument();
      expect(screen.getByText('Schritt 1 von 2')).toBeInTheDocument();
    });

    it('keeps the progress card until the first draft arrives', () => {
      m.gen.isGenerating = true;
      m.gen.steps = ['write', 'images'];
      m.gen.current = 'write';
      render(<CreateFlow />);
      expect(
        screen.getByRole('region', { name: 'KI generiert deine Seite …' })
      ).toBeInTheDocument();
      expect(screen.queryByRole('document')).toBeNull();
    });

    it('keeps the progress card until the name is written', () => {
      m.gen.isGenerating = true;
      m.gen.steps = ['write'];
      m.gen.current = 'write';
      m.gen.draft = { hero: { heading: '' } };
      render(<CreateFlow />);
      expect(
        screen.getByRole('region', { name: 'KI generiert deine Seite …' })
      ).toBeInTheDocument();
      expect(screen.queryByRole('document')).toBeNull();
    });

    it('cancels from the live page', async () => {
      m.gen.isGenerating = true;
      m.gen.steps = ['write'];
      m.gen.current = 'write';
      m.gen.draft = { hero: { heading: 'Lena' } };
      render(<CreateFlow />);
      await userEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
      expect(m.cancel).toHaveBeenCalledTimes(1);
    });

    it('keeps the page up while the site is stored, with nothing left to cancel', () => {
      m.isCreating = true;
      m.gen.draft = { hero: { heading: 'Lena Hoffmann' } };
      render(<CreateFlow />);
      expect(screen.getByRole('document', { name: 'Deine Website entsteht' })).toBeInTheDocument();
      expect(screen.getByText('Seite wird angelegt …')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Abbrechen' })).toBeNull();
    });
  });
});
