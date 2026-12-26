import { type VideoAiProjectDto, videoAiProjectDtoSchema } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { toast } from 'sonner';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor } from '../../test-utils';

import KiSchnittProjectPage from './KiSchnittProjectPage';
import { projectsQueryKey } from './videoAiApi';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const project = videoAiProjectDtoSchema.parse({
  id: ID(1),
  slugSuffix: 'hl1234',
  title: 'Sommerfest Mitschnitt',
  status: 'ready',
  error: null,
  brief: {
    mode: 'highlights',
    title: 'Sommerfest Mitschnitt',
    format: '9:16',
    style: 'talking-head-dynamisch',
  },
  inputs: [{ id: 'c1', mediaId: ID(9), role: 'footage', title: 'sommerfest.mp4' }],
  warnings: [],
  version: null,
  edl: null,
  versions: [],
  omitted: [],
  rationale: null,
  handedOff: false,
  highlights: [
    {
      id: 'h1',
      fromUnit: 'c1.s1',
      toUnit: 'c1.s4',
      start: 65,
      end: 118,
      titel: 'Der Radweg kommt',
      grund: 'Klare Aussage',
      score: 0.62,
      source: 'ki',
      childProjectId: null,
    },
    {
      id: 'h2',
      fromUnit: 'c1.s9',
      toUnit: 'c1.s12',
      start: 300,
      end: 362,
      titel: 'Warum wir das jetzt anpacken',
      grund: 'Starker Einstieg',
      score: 0.91,
      source: 'ohne-ki',
      childProjectId: null,
    },
    {
      id: 'h3',
      fromUnit: 'c1.s20',
      toUnit: 'c1.s22',
      start: 900,
      end: 950,
      titel: 'Schon geschnitten',
      grund: '',
      score: 0.7,
      source: 'ki',
      childProjectId: ID(2),
    },
  ],
  createdAt: '2026-12-08T09:00:00.000Z',
}) satisfies VideoAiProjectDto;

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

function render() {
  server.use(
    http.get('http://localhost/api/video-ai/projects/:ref', () => HttpResponse.json(project))
  );
  return renderWithProviders(
    <Routes>
      <Route path="/studio/ki-schnitt/:slug" element={<KiSchnittProjectPage />} />
    </Routes>,
    { route: '/studio/ki-schnitt/hl1234' }
  );
}

describe('KiSchnittHighlights', () => {
  it('shows the proposals best first, with score, length and the fallback note', async () => {
    const { container } = render();
    await screen.findByRole('heading', { level: 3, name: 'Warum wir das jetzt anpacken' });
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual([
      'Warum wir das jetzt anpacken',
      'Schon geschnitten',
      'Der Radweg kommt',
    ]);
    expect(
      screen.getByRole('heading', { level: 2, name: 'In deinem Video stecken 3 Clips' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Bewertung 91 von 100, Länge 1:02')).toBeInTheDocument();
    const title = screen.getByRole('heading', { level: 3, name: 'Warum wir das jetzt anpacken' });
    expect(title).toHaveClass('line-clamp-2', 'font-semibold');
    expect(screen.getAllByText('ohne KI')).toHaveLength(1);
    expect(screen.queryByText('Im Editor weiterbearbeiten')).toBeNull();
    expect(screen.getByText('Geschnitten')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '„Schon geschnitten“ verwerfen' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Zum Clip →' })).toHaveAttribute(
      'href',
      `/studio/ki-schnitt/${ID(2)}`
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('rounds the length to whole seconds before splitting minutes', async () => {
    server.use(
      http.get('http://localhost/api/video-ai/projects/:ref', () =>
        HttpResponse.json({
          ...project,
          highlights: [{ ...project.highlights![0]!, start: 0, end: 119.6 }],
        })
      )
    );
    renderWithProviders(
      <Routes>
        <Route path="/studio/ki-schnitt/:slug" element={<KiSchnittProjectPage />} />
      </Routes>,
      { route: '/studio/ki-schnitt/hl1234' }
    );
    expect(await screen.findByLabelText('Bewertung 62 von 100, Länge 2:00')).toBeInTheDocument();
  });

  it('shows a still frame from the API on each card', async () => {
    const { container } = render();
    await screen.findByRole('heading', { level: 3, name: 'Der Radweg kommt' });
    const srcs = Array.from(container.querySelectorAll('img')).map((i) => i.getAttribute('src'));
    expect(srcs.some((s) => s?.endsWith(`/video-ai/projects/${ID(1)}/highlights/h1/still`))).toBe(
      true
    );
    expect(srcs).toHaveLength(3);
    expect(container.querySelector('video')).toBeNull();
  });

  it('plays the range from the preview route only while a card is pointed at', async () => {
    const { container, user } = render();
    const title = await screen.findByRole('heading', { level: 3, name: 'Der Radweg kommt' });
    const cover = title.parentElement!.querySelector('.aspect-\\[9\\/16\\]')!;
    await user.hover(cover);
    const video = container.querySelector('video')!;
    expect(video.getAttribute('src')).toMatch(`/video-ai/projects/${ID(1)}/highlights/h1/preview`);
    expect(video.muted).toBe(true);
    await user.unhover(cover);
    expect(container.querySelector('video')).toBeNull();
  });

  it('offers Verwerfen behind the ⋯ menu for touch screens', async () => {
    vi.mocked(toast.success).mockClear();
    const sent: unknown[] = [];
    server.use(
      http.post(
        'http://localhost/api/video-ai/projects/:id/highlights/:highlightId/dismiss',
        async ({ params, request }) => {
          sent.push([
            params.highlightId,
            ((await request.json()) as { dismissed: boolean }).dismissed,
          ]);
          return HttpResponse.json({ success: true });
        }
      )
    );
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'Mehr zu „Der Radweg kommt“' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Verwerfen' }));
    await waitFor(() => expect(sent).toEqual([['h1', true]]));
  });

  it('cuts a proposal through the endpoint and opens the child project', async () => {
    const cut: string[] = [];
    server.use(
      http.post(
        'http://localhost/api/video-ai/projects/:id/highlights/:highlightId/cut',
        ({ params }) => {
          cut.push(`${String(params.id)}/${String(params.highlightId)}`);
          return HttpResponse.json({ projectId: ID(5), slugSuffix: 'child1' });
        }
      )
    );
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const { user } = render();
    server.use(
      http.get('http://localhost/api/video-ai/projects/child1', () =>
        HttpResponse.json({
          ...project,
          id: ID(5),
          slugSuffix: 'child1',
          title: 'Der Radweg kommt',
          brief: { ...project.brief, mode: 'statement' },
          highlights: null,
          parentProjectId: ID(1),
        })
      )
    );
    await user.click(await screen.findByRole('button', { name: '„Der Radweg kommt“ auswählen' }));
    await user.click(screen.getByRole('button', { name: 'Reel schneiden' }));
    await waitFor(() => expect(cut).toEqual([`${ID(1)}/h1`]));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: projectsQueryKey });
    expect(await screen.findByRole('link', { name: 'Zu den Vorschlägen' })).toBeInTheDocument();
  });

  it('cuts several chosen clips and shows them in the overview', async () => {
    const cut: string[] = [];
    server.use(
      http.post(
        'http://localhost/api/video-ai/projects/:id/highlights/:highlightId/cut',
        ({ params }) => {
          cut.push(String(params.highlightId));
          return HttpResponse.json({ projectId: ID(5), slugSuffix: 'child1' });
        }
      )
    );
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: '„Der Radweg kommt“ auswählen' }));
    await user.click(
      screen.getByRole('button', { name: '„Warum wir das jetzt anpacken“ auswählen' })
    );
    expect(screen.getByText('2 Bäume')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '2 Reels schneiden' }));
    await waitFor(() => expect(cut).toEqual(['h2', 'h1']));
  });

  it('shows a clear message when another KI-Schnitt is running', async () => {
    server.use(
      http.post('http://localhost/api/video-ai/projects/:id/highlights/:highlightId/cut', () =>
        HttpResponse.json({ error: 'Es läuft schon ein KI-Schnitt.' }, { status: 409 })
      )
    );
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: '„Der Radweg kommt“ auswählen' }));
    await user.click(screen.getByRole('button', { name: 'Reel schneiden' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Es läuft schon ein KI-Schnitt.'));
  });

  it('shows no cut and design steps while the search runs', async () => {
    server.use(
      http.get('http://localhost/api/video-ai/projects/:ref', () =>
        HttpResponse.json({ ...project, status: 'analyzing', highlights: null })
      )
    );
    renderWithProviders(
      <Routes>
        <Route path="/studio/ki-schnitt/:slug" element={<KiSchnittProjectPage />} />
      </Routes>,
      { route: '/studio/ki-schnitt/hl1234' }
    );
    await screen.findByRole('button', { name: 'Abbrechen' });
    expect(screen.getByText('Clips werden gesucht')).toBeInTheDocument();
    expect(screen.queryByText('Untertitel und Titel')).toBeNull();
  });

  it('stores a dismiss, keeps it after the refetch and takes it back', async () => {
    vi.mocked(toast.success).mockClear();
    let stored = project;
    const sent: unknown[] = [];
    server.use(
      http.post(
        'http://localhost/api/video-ai/projects/:id/highlights/:highlightId/dismiss',
        async ({ params, request }) => {
          const body = (await request.json()) as { dismissed: boolean };
          sent.push([params.highlightId, body.dismissed]);
          stored = {
            ...stored,
            highlights: stored.highlights!.map((h) =>
              h.id === params.highlightId ? { ...h, dismissed: body.dismissed } : h
            ),
          };
          return HttpResponse.json({ success: true });
        }
      ),
      http.get('http://localhost/api/video-ai/projects/:ref', () => HttpResponse.json(stored))
    );
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/studio/ki-schnitt/:slug" element={<KiSchnittProjectPage />} />
      </Routes>,
      { route: '/studio/ki-schnitt/hl1234' }
    );
    await user.click(await screen.findByRole('button', { name: '„Der Radweg kommt“ verwerfen' }));
    expect(screen.queryByRole('heading', { name: 'Der Radweg kommt' })).toBeNull();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Der Radweg kommt' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Verworfene zeigen (1)' }));
    await user.click(screen.getByRole('button', { name: '„Der Radweg kommt“ zurückholen' }));
    await waitFor(() =>
      expect(sent).toEqual([
        ['h1', true],
        ['h1', false],
      ])
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: /Verworfene/ })).toBeNull());
    expect(screen.getByRole('heading', { name: 'Der Radweg kommt' })).toBeInTheDocument();
  });
});
