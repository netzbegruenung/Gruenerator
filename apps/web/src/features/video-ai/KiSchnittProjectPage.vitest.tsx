import {
  type VideoAiHookTitleVariant,
  type VideoAiProjectDto,
  videoAiProjectDtoSchema,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Announcer } from '@gruenerator/ui';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor } from '../../test-utils';

import KiSchnittProjectPage from './KiSchnittProjectPage';

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const base = videoAiProjectDtoSchema.parse({
  id: ID(1),
  slugSuffix: 'abc123',
  title: 'Statement Radweg Sauerlacher Straße',
  status: 'queued',
  error: null,
  brief: {
    title: 'Statement Radweg Sauerlacher Straße',
    format: '9:16',
    style: 'talking-head-dynamisch',
  },
  inputs: [{ id: 'c1', mediaId: ID(9), role: 'footage', title: 'IMG_4411.mov' }],
  warnings: [],
  version: null,
  edl: null,
  versions: [],
  omitted: [],
  rationale: null,
  handedOff: false,
  createdAt: '2026-11-18T09:00:00.000Z',
});

const ready = videoAiProjectDtoSchema.parse({
  ...base,
  slugSuffix: 'ready1',
  status: 'ready',
  warnings: ['„IMG_4412.mov“ ist über weite Strecken unscharf.'],
  version: 2,
  edl: {
    version: 1,
    format: '9:16',
    segments: [{ unitId: 'c1.s5' }, { unitId: 'c1.s6' }],
    captions: { enabled: true, template: 'tanne' },
    overlays: [{ kind: 'logo', placement: 'ecke' }],
    music: null,
  },
  versions: [
    { version: 1, summary: 'Erster Schnitt', createdAt: base.createdAt },
    { version: 2, summary: 'Intro kürzer', createdAt: base.createdAt },
  ],
  omitted: [
    { unitId: 'c1.s1', text: 'Okay, läuft die Kamera?', reason: 'Gerede vor der Aufnahme' },
  ],
  rationale: 'Der stärkste Satz steht als Hook vorn.',
});

const active = videoAiProjectDtoSchema.parse({
  ...base,
  id: ID(3),
  slugSuffix: 'active1',
  status: 'analyzing',
});

const failed = videoAiProjectDtoSchema.parse({
  ...base,
  id: ID(4),
  slugSuffix: 'failed1',
  status: 'failed',
  error: 'In den Videos wird nichts gesprochen.',
});

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

function serve(project: VideoAiProjectDto) {
  const parsed = videoAiProjectDtoSchema.parse(project);
  server.use(
    http.get('http://localhost/api/video-ai/projects/:ref', () => HttpResponse.json(parsed))
  );
}

function render(route: string) {
  return renderWithProviders(
    <>
      <Announcer />
      <Routes>
        <Route path="/studio/ki-schnitt/:slug" element={<KiSchnittProjectPage />} />
      </Routes>
    </>,
    { route }
  );
}

describe('KiSchnittProjectPage', () => {
  it('trashes a failed project and shows no empty error line', async () => {
    serve({ ...failed, error: null });
    const removed: string[] = [];
    server.use(
      http.delete('http://localhost/api/video-ai/projects/:id', ({ params }) => {
        removed.push(String(params.id));
        return HttpResponse.json({ success: true });
      })
    );
    const { container, user } = render('/studio/ki-schnitt/failed1');
    const trash = await screen.findByRole('button', { name: 'In den Papierkorb' });
    expect(screen.getByRole('alert').querySelectorAll('p:empty')).toHaveLength(0);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(trash);
    await waitFor(() => expect(removed).toEqual([failed.id]));
  });

  it('shows a cancelled project as a status, not as an error', async () => {
    serve({ ...failed, id: ID(5), slugSuffix: 'cancel1', status: 'cancelled', error: null });
    const { container } = render('/studio/ki-schnitt/cancel1');
    expect(await screen.findByRole('heading', { name: 'Abgebrochen' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Abgebrochen');
    expect(screen.getByRole('button', { name: 'In den Papierkorb' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Neuen KI-Schnitt anlegen' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('marks the running step while the worker is cutting', async () => {
    serve({ ...active, status: 'cutting' });
    const { container } = render('/studio/ki-schnitt/active1');
    expect(await screen.findByText('Schneiden')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('Sichten')).not.toHaveAttribute('aria-current');
    expect(screen.getByText('Gestalten')).not.toHaveAttribute('aria-current');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('marks no step while the project is still queued', async () => {
    serve({ ...active, status: 'queued' });
    render('/studio/ki-schnitt/active1');
    await screen.findByText('Sichten');
    for (const step of ['Sichten', 'Schneiden', 'Gestalten']) {
      expect(screen.getByText(step)).not.toHaveAttribute('aria-current');
    }
  });

  it('keeps the section headings below the page title and passes axe', async () => {
    serve(ready);
    const { container } = render('/studio/ki-schnitt/ready1');
    const h2 = await screen.findByRole('heading', { level: 2, name: 'Rausgeschnitten' });
    expect(h2.className).toContain('text-lg');
    expect(screen.getByRole('heading', { level: 2, name: 'Hinweise zum Material' })).toHaveClass(
      'sr-only'
    );
    expect(screen.getByText('Der stärkste Satz steht als Hook vorn.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'In den Papierkorb' })).toBeInTheDocument();
    // The preview iframe points at the separate editor app, which jsdom does not load;
    // axe would try to message into it ("Respondable target must be a frame").
    expect(await axe(container, { iframes: false })).toHaveNoViolations();
  });

  describe('hook title picker', () => {
    const variants: VideoAiHookTitleVariant[] = [
      { art: 'widerspruch', text: 'Der Radweg ist kein Luxus' },
      { art: 'ergebnis', text: '300 Meter neuer Radweg' },
      { art: 'frage', text: 'Wer sperrt hier eigentlich?' },
    ];
    const withHook = (
      hookTitleVariants: VideoAiHookTitleVariant[] | null,
      text = '300 Meter neuer Radweg'
    ) => ({
      ...ready,
      edl: {
        ...ready.edl!,
        overlays: [
          {
            kind: 'titel' as const,
            preset: 'hook' as const,
            text,
            atUnit: 'c1.s5',
            durationSeconds: 3,
          },
        ],
        hookTitleVariants,
      },
    });

    const ops = () => {
      const bodies: unknown[] = [];
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/ops', async ({ request }) => {
          const body = (await request.json()) as { ops: { text: string }[] };
          bodies.push(body);
          return HttpResponse.json(
            videoAiProjectDtoSchema.parse(withHook(variants, body.ops[0]!.text))
          );
        })
      );
      return bodies;
    };

    it('shows the field without suggestions when there are no variants', async () => {
      serve(withHook(null));
      render('/studio/ki-schnitt/ready1');
      expect(await screen.findByRole('textbox', { name: 'Hook-Titel' })).toHaveValue(
        '300 Meter neuer Radweg'
      );
      expect(screen.queryByRole('list', { name: /Vorschläge/ })).not.toBeInTheDocument();
    });

    it('shows no field when the cut has no hook title', async () => {
      const noHook = withHook(variants);
      serve({ ...noHook, edl: { ...noHook.edl, overlays: [] } });
      render('/studio/ki-schnitt/ready1');
      await screen.findByRole('heading', { level: 2, name: 'Rausgeschnitten' });
      expect(screen.queryByRole('textbox', { name: 'Hook-Titel' })).not.toBeInTheDocument();
    });

    it('fills the field from a suggestion and sends set_hook_title', async () => {
      serve(withHook(variants));
      const bodies = ops();
      const { container, user } = render('/studio/ki-schnitt/ready1');
      const field = await screen.findByRole('textbox', { name: 'Hook-Titel' });
      expect(screen.getByRole('button', { name: '300 Meter neuer Radweg' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
      await user.click(screen.getByRole('button', { name: 'Wer sperrt hier eigentlich?' }));
      expect(field).toHaveValue('Wer sperrt hier eigentlich?');
      await waitFor(() =>
        expect(bodies).toEqual([
          {
            baseVersion: 2,
            ops: [{ kind: 'set_hook_title', text: 'Wer sperrt hier eigentlich?' }],
          },
        ])
      );
    });

    it('saves a typed title on Enter and keeps the focus in the field', async () => {
      serve(withHook(variants));
      const bodies = ops();
      const { user } = render('/studio/ki-schnitt/ready1');
      const field = await screen.findByRole('textbox', { name: 'Hook-Titel' });
      await user.clear(field);
      await user.type(field, '  Radweg jetzt  {Enter}');
      await waitFor(() =>
        expect(bodies).toEqual([
          { baseVersion: 2, ops: [{ kind: 'set_hook_title', text: 'Radweg jetzt' }] },
        ])
      );
      await waitFor(() => expect(field).toHaveValue('Radweg jetzt'));
      expect(field).toHaveFocus();
    });

    it('restores the title instead of saving an empty field', async () => {
      serve(withHook(variants));
      const bodies = ops();
      const { user } = render('/studio/ki-schnitt/ready1');
      const field = await screen.findByRole('textbox', { name: 'Hook-Titel' });
      await user.clear(field);
      await user.tab();
      expect(field).toHaveValue('300 Meter neuer Radweg');
      expect(bodies).toEqual([]);
    });

    it('ignores a second suggestion while the op is pending', async () => {
      serve(withHook(variants));
      let calls = 0;
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/ops', async () => {
          calls += 1;
          await gate;
          return HttpResponse.json(videoAiProjectDtoSchema.parse(withHook(variants)));
        })
      );
      const { user } = render('/studio/ki-schnitt/ready1');
      await user.click(await screen.findByRole('button', { name: 'Wer sperrt hier eigentlich?' }));
      await waitFor(() => expect(calls).toBe(1));
      await user.click(screen.getByRole('button', { name: 'Der Radweg ist kein Luxus' }));
      expect(calls).toBe(1);
      release();
    });
  });

  describe('finished video', () => {
    const renderDto = (over: Record<string, unknown>) => ({
      id: ID(7),
      version: 2,
      status: 'queued',
      error: null,
      videoShareToken: null,
      coverShareToken: null,
      postTexts: null,
      createdAt: base.createdAt,
      ...over,
    });
    const withRender = (over: Record<string, unknown> | null) =>
      videoAiProjectDtoSchema.parse({ ...ready, renders: over ? [renderDto(over)] : [] });

    it('starts a render of the shown version', async () => {
      serve(withRender(null));
      const bodies: unknown[] = [];
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/renders', async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json(renderDto({}), { status: 202 });
        })
      );
      const { user } = render('/studio/ki-schnitt/ready1');
      await user.click(await screen.findByRole('button', { name: 'Fertiges Video erstellen' }));
      await waitFor(() => expect(bodies).toEqual([{ version: 2 }]));
      expect(screen.getByRole('button', { name: 'Im Editor weiterbearbeiten' })).toBeEnabled();
    });

    it('shows a running render and polls until it is done', async () => {
      let calls = 0;
      server.use(
        http.get('http://localhost/api/video-ai/projects/:ref', () => {
          calls += 1;
          return HttpResponse.json(
            withRender(
              calls < 2
                ? { status: 'rendering' }
                : { status: 'ready', videoShareToken: 'v'.repeat(8) }
            )
          );
        })
      );
      render('/studio/ki-schnitt/ready1');
      expect(await screen.findByText('Das Video wird gerendert …')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Fertiges Video erstellen' })).toBeDisabled();
      expect(
        await screen.findByRole('link', { name: /Herunterladen/ }, { timeout: 6000 })
      ).toHaveAttribute('href', expect.stringContaining('/share/vvvvvvvv/download'));
    }, 10000);

    it('shows download, cover and six post texts with copy', async () => {
      serve(
        withRender({
          status: 'ready',
          videoShareToken: 'v'.repeat(8),
          coverShareToken: 'c'.repeat(8),
          postTexts: {
            instagram: 'Insta-Text',
            tiktok: 'Tik-Text',
            youtube_shorts: 'Shorts-Text',
            linkedin: 'In-Text',
            bluesky: 'Sky-Text',
            mastodon: 'Mastodon-Text',
          },
        })
      );
      const { container, user } = render('/studio/ki-schnitt/ready1');
      expect(await screen.findByRole('link', { name: /Herunterladen/ })).toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'Cover des fertigen Videos' })).toBeInTheDocument();
      expect(container.querySelectorAll('details')).toHaveLength(6);
      await user.click(screen.getByText('Instagram'));
      await user.click(screen.getByRole('button', { name: /Kopieren.*Instagram/ }));
      expect(await screen.findByText('Text für Instagram kopiert.')).toBeInTheDocument();
      expect(await navigator.clipboard.readText()).toBe('Insta-Text');
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
    });

    it('keeps the finished video after the hand-off, without the start controls', async () => {
      serve({
        ...withRender({ status: 'ready', videoShareToken: 'v'.repeat(8) }),
        handedOff: true,
      });
      render('/studio/ki-schnitt/ready1');
      expect(await screen.findByRole('link', { name: /Herunterladen/ })).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Fertiges Video erstellen' })
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('radio', { name: 'Tanne' })).not.toBeInTheDocument();
    });

    it('shows a running render of another version and keeps an older finished one', async () => {
      serve(
        videoAiProjectDtoSchema.parse({
          ...ready,
          renders: [
            renderDto({ id: ID(8), version: 1, status: 'rendering' }),
            renderDto({
              id: ID(7),
              version: 3,
              status: 'ready',
              videoShareToken: 'o'.repeat(8),
            }),
          ],
        })
      );
      render('/studio/ki-schnitt/ready1');
      expect(await screen.findByText('Version 1 wird gerendert …')).toBeInTheDocument();
      expect(
        await screen.findByRole('heading', { name: 'Fertiges Video von Version 3' })
      ).toBeInTheDocument();
    });

    it('shows the failure sentence from the server', async () => {
      serve(withRender({ status: 'failed', error: 'Der Server hat das Video nicht geschafft.' }));
      render('/studio/ki-schnitt/ready1');
      expect(await screen.findByText('Der Server hat das Video nicht geschafft.')).toBeVisible();
    });

    it('sends set_captions when a template is picked', async () => {
      serve(withRender(null));
      const bodies: unknown[] = [];
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/ops', async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json(withRender(null));
        })
      );
      const { container, user } = render('/studio/ki-schnitt/ready1');
      expect(await screen.findByRole('radio', { name: 'Tanne' })).toBeChecked();
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
      await user.click(screen.getByRole('radio', { name: 'Grashalm' }));
      await waitFor(() =>
        expect(bodies).toEqual([
          { baseVersion: 2, ops: [{ kind: 'set_captions', enabled: true, template: 'grashalm' }] },
        ])
      );
    });
  });

  describe('clip pager', () => {
    const PARENT = ID(5);
    const parent = videoAiProjectDtoSchema.parse({
      ...base,
      id: PARENT,
      slugSuffix: 'long01',
      status: 'ready',
      brief: { ...base.brief, mode: 'highlights' },
      highlights: [
        {
          id: 'a',
          fromUnit: 'c1.s1',
          toUnit: 'c1.s2',
          start: 0,
          end: 30,
          titel: 'A',
          grund: '',
          score: 0.5,
          source: 'ki',
          childProjectId: ID(6),
        },
        {
          id: 'b',
          fromUnit: 'c1.s3',
          toUnit: 'c1.s4',
          start: 40,
          end: 70,
          titel: 'B',
          grund: '',
          score: 0.9,
          source: 'ki',
          childProjectId: ID(1),
          bewertung: { einstieg: 'stark', aussage: 'mittel', verstaendlich: 'stark' },
        },
        {
          id: 'c',
          fromUnit: 'c1.s5',
          toUnit: 'c1.s6',
          start: 80,
          end: 99,
          titel: 'C',
          grund: '',
          score: 0.7,
          source: 'ki',
          childProjectId: null,
        },
      ],
    });
    const child = { ...ready, parentProjectId: PARENT };

    function serveBoth() {
      server.use(
        http.get('http://localhost/api/video-ai/projects/:ref', ({ params }) =>
          HttpResponse.json(params.ref === PARENT ? parent : videoAiProjectDtoSchema.parse(child))
        )
      );
    }

    it('counts the cut clips best first, links the next one and shows the ratings', async () => {
      serveBoth();
      const { container } = render('/studio/ki-schnitt/ready1');
      const nav = await screen.findByRole('navigation', { name: 'Clips aus demselben Video' });
      expect(nav).toHaveTextContent('1 / 2');
      expect(screen.getByRole('link', { name: 'Nächster Clip' })).toHaveAttribute(
        'href',
        `/studio/ki-schnitt/${ID(6)}`
      );
      expect(screen.queryByRole('link', { name: 'Vorheriger Clip' })).not.toBeInTheDocument();
      expect(await screen.findByLabelText('Einschätzung der KI')).toHaveTextContent(
        'EinstiegstarkAussagemittelVerständlichstark'
      );
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
      expect(screen.getByRole('link', { name: '← Zu den Vorschlägen' })).toHaveAttribute(
        'href',
        `/studio/ki-schnitt/${PARENT}`
      );
    });

    it('shows no pager on a project without a parent', async () => {
      serve(ready);
      render('/studio/ki-schnitt/ready1');
      await screen.findByRole('heading', { level: 2, name: 'Rausgeschnitten' });
      expect(screen.queryByRole('navigation', { name: /Clips/ })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: '← Alle KI-Schnitte' })).toBeInTheDocument();
      expect(screen.queryByLabelText('Einschätzung der KI')).not.toBeInTheDocument();
    });
  });
});
