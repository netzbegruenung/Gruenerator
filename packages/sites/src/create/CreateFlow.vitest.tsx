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
  checkSubdomain: vi.fn(),
  generate: vi.fn(),
  cancel: vi.fn(),
  toastError: vi.fn(),
  /** undefined: still loading. */
  projects: [] as Array<{ id: string; name: string; isAdmin: boolean }> | undefined,
  sites: [] as Array<{ subdomain: string; group: null; is_creator: boolean }>,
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
  useSiteList: () => ({ sites: m.sites, limit: 25 }),
  useSiteByHandle: () => ({ site: null, locale: null }),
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
vi.mock('./PixelGame', () => ({ PixelGame: () => <div data-testid="spiel" /> }));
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
/** The generated page as stored: the hero full-width, no blog. */
const STORED = {
  pages: [
    {
      ...SECTIONS.pages[0]!,
      blocks: [{ id: 'hero', type: 'hero', layout: 'vollbild' }, SECTIONS.pages[0]!.blocks[1]],
    },
  ],
};
const generated = {
  site_title: 'Anna',
  tagline: 'Hallo',
  contact_email: 'a@b.de',
  sections: SECTIONS,
};

const LIMIT_REACHED =
  'Du hast die Höchstzahl an Websites erreicht. Lösche eine, um eine neue anzulegen.';
const fullQuota = () =>
  Array.from({ length: 25 }, (_, i) => ({ subdomain: `s${i}`, group: null, is_creator: true }));

const ABOUT = 'Anna, Stadträtin, Klimaschutz';

/** Says who one is and sends it: that is the whole creator. */
async function describe_(ui: ReactElement = <CreateFlow />) {
  const user = userEvent.setup();
  render(ui);
  await user.click(screen.getByLabelText('Über dich'));
  await user.paste(ABOUT);
  await user.click(screen.getByRole('button', { name: 'Absenden' }));
  return user;
}

/** The part of the build plan with this label: waiting, active or done. */
const partState = (label: string) =>
  screen.getByText(label, { selector: 'li > span' }).closest('li')?.getAttribute('data-state');

/** Whether the phone shows the layer this element sits in. */
const onScreen = (el: HTMLElement) => el.closest('[data-on]')?.getAttribute('data-on') === 'true';

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  expect(await screen.findByText('Deine Website ist da.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Im Editor bearbeiten' }));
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
    m.sites = [];
    m.gen.steps = [];
    m.gen.current = null;
    m.gen.isGenerating = false;
    m.gen.isFlyer = false;
    m.gen.draft = null;
    m.isCreating = false;
  });

  it('plays the game until the person clicks into the input, then shows the empty page', async () => {
    const user = userEvent.setup();
    render(<CreateFlow />);
    expect(onScreen(screen.getByTestId('spiel'))).toBe(true);
    await user.click(screen.getByLabelText('Über dich'));
    expect(onScreen(screen.getByTestId('spiel'))).toBe(false);
    // Clicking elsewhere keeps the page: the game does not come back.
    await user.click(document.body);
    expect(onScreen(screen.getByTestId('spiel'))).toBe(false);
  });

  it('adds a sentence start from a pill and shows the sample page while typing', async () => {
    const user = userEvent.setup();
    render(<CreateFlow />);
    await user.click(screen.getByRole('button', { name: '+ Name' }));
    expect(screen.getByLabelText('Über dich')).toHaveValue('Ich bin ');
    await user.type(screen.getByLabelText('Über dich'), 'Lena Hoffmann');
    // A fixed sample, not a reading of the text: nothing of the input is drawn before the model.
    const page = screen.getByRole('document', { name: 'Deine Website entsteht' });
    expect(page).toHaveTextContent('Anna');
    expect(page).not.toHaveTextContent('Lena Hoffmann');
  });

  it('builds the site right after the input, full-width without blog, and opens the editor', async () => {
    m.generate.mockResolvedValue(generated);
    const user = await describe_();
    await openEditor(user);
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/anna');
    expect(m.generate).toHaveBeenCalledWith({ description: ABOUT }, 'a@b.de');
    expect(m.createSite).toHaveBeenCalledWith(
      expect.objectContaining({
        subdomain: 'anna',
        sections: STORED,
        site_title: 'Anna',
        contact_email: 'a@b.de',
      })
    );
    expect(m.createSite.mock.calls[0]?.[0]).not.toHaveProperty('group_id');
  });

  it('takes the next free address past the own and the taken ones', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockResolvedValue({ subdomain: 'anna-4' });
    m.checkSubdomain.mockImplementation(({ query }: { query: { subdomain: string } }) =>
      Promise.resolve({ status: 200, body: { available: query.subdomain !== 'anna-3' } })
    );
    await describe_(<CreateFlow ownHandles={['anna', 'anna-2']} />);
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(expect.objectContaining({ subdomain: 'anna-4' }))
    );
  });

  it('puts the site into a project once the personal quota is used up', async () => {
    m.projects = [
      { id: 'g2', name: 'Fraktion', isAdmin: false },
      { id: 'g1', name: 'Kreisverband', isAdmin: true },
    ];
    m.sites = fullQuota();
    m.generate.mockResolvedValue(generated);
    await describe_();
    expect(screen.queryByText(LIMIT_REACHED)).toBeNull();
    await waitFor(() =>
      expect(m.createSite).toHaveBeenCalledWith(expect.objectContaining({ group_id: 'g1' }))
    );
  });

  it('says the limit is reached and takes no input', () => {
    m.sites = fullQuota();
    render(<CreateFlow />);
    expect(screen.getByText(LIMIT_REACHED)).toBeInTheDocument();
    expect(screen.getByLabelText('Über dich')).toBeDisabled();
  });

  it('claims no limit while the projects are loading', () => {
    m.sites = fullQuota();
    m.projects = undefined;
    render(<CreateFlow />);
    expect(screen.queryByText(LIMIT_REACHED)).toBeNull();
  });

  it('shows a retryable error and runs again on retry', async () => {
    m.generate
      .mockRejectedValueOnce(new SiteGenerationError('Die Verbindung ist abgebrochen.', true))
      .mockResolvedValueOnce(generated);
    const user = await describe_();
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
    const user = await describe_();
    expect(await screen.findByText('Die Seite konnte nicht angelegt werden.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Noch einmal versuchen' }));
    await waitFor(() => expect(m.createSite).toHaveBeenCalledTimes(2));
    expect(m.createSite).toHaveBeenLastCalledWith(expect.objectContaining({ sections: STORED }));
    expect(m.generate).toHaveBeenCalledTimes(1);
  });

  it('offers no retry for a final error and lets the person change the text', async () => {
    m.generate.mockRejectedValue(new SiteGenerationError('Nicht lesbar.', false));
    const user = await describe_();
    expect(await screen.findByText('Nicht lesbar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Noch einmal versuchen' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Text ändern' }));
    expect(screen.getByLabelText('Über dich')).toBeEnabled();
    expect(screen.getByLabelText('Über dich')).toHaveValue(ABOUT);
  });

  it('shows no error toast for a consent 403', async () => {
    m.generate.mockRejectedValue(new SitesApiError(403, 'E', true));
    await describe_();
    await waitFor(() => expect(m.generate).toHaveBeenCalled());
    expect(m.toastError).not.toHaveBeenCalled();
  });

  it('opens the editor when an earlier attempt already stored the site', async () => {
    m.generate.mockResolvedValue(generated);
    m.createSite.mockRejectedValue(new SitesApiError(400, 'Diese Adresse ist bereits vergeben'));
    m.getSiteByHandle.mockResolvedValue({ status: 200, body: {} });
    const user = await describe_();
    await openEditor(user);
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/anna');
    expect(m.toastError).not.toHaveBeenCalled();
  });

  describe('while the page grows', () => {
    const forever = () => new Promise<never>(() => {});

    it('keeps a block off the page until the model has finished it', async () => {
      m.generate.mockImplementation(forever);
      m.gen.isGenerating = true;
      m.gen.current = 'write';
      m.gen.draft = { hero: { heading: 'Lena Hoffmann' } };
      await describe_();
      expect(
        screen.getByRole('document', { name: 'Deine Website entsteht' })
      ).not.toHaveTextContent('Lena Hoffmann');
      expect(partState('Aufmacher')).toBe('active');
      expect(partState('Bilder')).toBe('waiting');
    });

    it('builds in the end screen without the input', async () => {
      m.generate.mockImplementation(forever);
      m.gen.isGenerating = true;
      m.gen.draft = { hero: { heading: '' } };
      await describe_();
      expect(onScreen(screen.getByRole('document', { name: 'Deine Website entsteht' }))).toBe(true);
      expect(screen.queryByTestId('spiel')).toBeNull();
      expect(screen.getByText('Deine Website entsteht.')).toBeInTheDocument();
      expect(partState('Aufmacher')).toBe('active');
      // The controls come only with the finished site.
      expect(screen.queryByRole('button', { name: 'Im Editor bearbeiten' })).toBeNull();
      expect(screen.queryByRole('group', { name: 'Ansicht' })).toBeNull();
    });

    it('cancels and keeps the input for another try', async () => {
      m.generate.mockImplementation(forever);
      m.gen.isGenerating = true;
      const user = await describe_();
      await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
      expect(m.cancel).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Über dich')).toHaveValue(ABOUT);
    });

    it('has nothing left to cancel while the site is stored', async () => {
      m.generate.mockImplementation(forever);
      m.isCreating = true;
      m.gen.draft = { hero: { heading: 'Lena Hoffmann' } };
      await describe_();
      // The plan only ticks „Bilder“ once the last block has had its time on the page.
      expect(screen.queryByRole('button', { name: 'Abbrechen' })).toBeNull();
    });
  });
});
