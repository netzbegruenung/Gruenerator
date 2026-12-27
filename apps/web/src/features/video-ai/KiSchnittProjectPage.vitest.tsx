import {
  type VideoAiProjectDto,
  type VideoAiTimeline,
  videoAiProjectDtoSchema,
  videoAiTimelineSchema,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Announcer } from '@gruenerator/ui';
import { fireEvent } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

/** Every sentence as `[unitId, text]`; without a unit id = an older server. */
function timeline(version: number, sentences: [string | null, string][]): VideoAiTimeline {
  return videoAiTimelineSchema.parse({
    projectId: ready.id,
    version,
    locale: 'de-DE',
    edl: ready.edl,
    duration: 12,
    pieces: [],
    words: sentences.flatMap(([unitId, text], segmentIndex) =>
      text.split(' ').map((w) => ({
        text: w,
        outStart: 0,
        outEnd: 1,
        segmentIndex,
        ...(unitId ? { unitId } : {}),
      }))
    ),
    clips: [],
    assets: [],
    person: null,
  });
}

function serveTimelines(byVersion: Record<number, [string | null, string][]>) {
  server.use(
    http.get('http://localhost/api/video-ai/projects/:id/timeline', ({ request }) => {
      const version = Number(new URL(request.url).searchParams.get('version'));
      return HttpResponse.json(timeline(version, byVersion[version] ?? []));
    })
  );
}

beforeEach(() => serveTimelines({}));
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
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
        <Route path="/studio/ki-schnitt/:slug/:step" element={<KiSchnittProjectPage />} />
      </Routes>
    </>,
    { route }
  );
}

describe('KiSchnittProjectPage', () => {
  it('says what went wrong, that the files are there, and trashes on demand', async () => {
    serve({ ...failed, inputs: [{ ...failed.inputs[0], durationSeconds: 150 }] });
    const removed: string[] = [];
    server.use(
      http.delete('http://localhost/api/video-ai/projects/:id', ({ params }) => {
        removed.push(String(params.id));
        return HttpResponse.json({ success: true });
      })
    );
    const { container, user } = render('/studio/ki-schnitt/failed1');
    expect(await screen.findByRole('heading', { name: 'Das hat nicht geklappt' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'In den Videos wird nichts gesprochen. Deine Videos sind noch da, 1,25 Bäume hast du zurück.'
    );
    expect(screen.getByRole('link', { name: 'Material ändern' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'In den Papierkorb' }));
    await waitFor(() => expect(removed).toEqual([failed.id]));
  });

  it('does not claim a refund while the price still counts for another reel', async () => {
    serve({ ...failed, retryPaid: true });
    render('/studio/ki-schnitt/failed1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Kostet nichts.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('zurück');
  });

  it('offers no second try when nobody speaks in the videos', async () => {
    serve({ ...failed, retryPointless: true });
    render('/studio/ki-schnitt/failed1');
    expect(await screen.findByRole('link', { name: 'Material ändern' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nochmal versuchen' })).toBeNull();
  });

  it('shows a cancelled project as a status, not as an error', async () => {
    serve({ ...failed, id: ID(5), slugSuffix: 'cancel1', status: 'cancelled', error: null });
    const { container } = render('/studio/ki-schnitt/cancel1');
    expect(await screen.findByRole('heading', { name: 'Abgebrochen' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).not.toHaveTextContent('zurück');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('asks before it stops a running cut and says that the trees are gone', async () => {
    let cancels = 0;
    const running = { ...active, inputs: [{ ...active.inputs[0], durationSeconds: 150 }] };
    serve(running);
    server.use(
      http.post('http://localhost/api/video-ai/projects/:id/cancel', () => {
        cancels += 1;
        serve({ ...running, status: 'cancelled' });
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = render('/studio/ki-schnitt/active1');
    await user.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    const dialog = screen.getByRole('alertdialog', { name: 'KI-Schnitt abbrechen?' });
    expect(dialog).toHaveTextContent(
      'Deine Videos bleiben da. 1,25 Bäume bekommst du nicht zurück, der KI-Schnitt läuft schon.'
    );
    expect(await axe(dialog)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Weiterlaufen lassen' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(cancels).toBe(0);
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await user.click(screen.getByRole('button', { name: 'Ja, abbrechen' }));
    expect(await screen.findByRole('heading', { name: 'Abgebrochen' })).toHaveFocus();
    expect(cancels).toBe(1);
  });

  it('corrects the answer when the cut starts while the question is open', async () => {
    serve(base);
    const { user } = render('/studio/ki-schnitt/abc123');
    await user.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('bekommst du zurück, solange');
    serve({ ...base, status: 'cutting' });
    await waitFor(() => expect(dialog).toHaveTextContent('bekommst du nicht zurück'), {
      timeout: 8000,
    });
    await user.click(screen.getByRole('button', { name: 'Weiterlaufen lassen' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Abbrechen' })).toHaveFocus());
  }, 15000);

  it.each([
    ['promises the trees back while a cut waits', null, 'bekommst du zurück, solange'],
    ['promises nothing for a waiting reel of a shared upload', [], 'Deine Videos bleiben da.'],
  ])('%s', async (_name, themes, text) => {
    serve({ ...base, themes });
    const { user } = render('/studio/ki-schnitt/abc123');
    await user.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(text);
    if (themes) expect(dialog).not.toHaveTextContent('Bäume');
  });

  it('marks the running step and names a clip that is left out', async () => {
    serve({
      ...active,
      status: 'cutting',
      analysedClipIds: ['c1'],
      skippedClips: [{ clipId: 'c1', reason: 'Die Datei lässt sich nicht lesen.' }],
    });
    const { container } = render('/studio/ki-schnitt/active1');
    expect(await screen.findByText('Szenen werden geschnitten')).toHaveAttribute(
      'aria-current',
      'step'
    );
    expect(screen.getByText('Angesehen')).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('region', { name: 'Stand' })).toHaveTextContent(
      'IMG_4411.mov ist nicht dabei. Die Datei lässt sich nicht lesen. Der Schnitt läuft weiter.'
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('starts a failed project again without a new upload and polls until it is ready', async () => {
    let state: VideoAiProjectDto = failed;
    let retries = 0;
    server.use(
      http.get('http://localhost/api/video-ai/projects/:ref', () => {
        const now = state;
        if (state.status === 'queued') state = { ...ready, id: failed.id };
        return HttpResponse.json(now);
      }),
      http.post('http://localhost/api/video-ai/projects/:id/retry', () => {
        retries += 1;
        state = { ...failed, status: 'queued', error: null };
        return HttpResponse.json(state, { status: 202 });
      })
    );
    const { container, user } = render('/studio/ki-schnitt/failed1');
    await user.click(await screen.findByRole('button', { name: 'Nochmal versuchen' }));
    const panel = await screen.findByRole('region', { name: 'Stand' });
    expect(retries).toBe(1);
    await waitFor(() => expect(panel).toHaveFocus());
    expect(await axe(container)).toHaveNoViolations();
    expect(
      await screen.findByRole('region', { name: 'Szenen' }, { timeout: 8000 })
    ).toBeInTheDocument();
  }, 12000);

  describe('several topics', () => {
    const theme = (n: number, title: string, matchesBrief: boolean) => ({
      id: `t${n}`,
      title,
      quote: `Satz ${n}.`,
      seconds: 65,
      clipIds: ['c1'],
      matchesBrief,
    });
    const asking = (matches: boolean) =>
      videoAiProjectDtoSchema.parse({
        ...base,
        slugSuffix: 'themes',
        status: 'ready',
        themes: [theme(1, 'Leben auf dem Dorf', matches), theme(2, 'Weihnachtsgruß', false)],
        chosenThemeIds: null,
      });
    const answer = () => {
      const bodies: unknown[] = [];
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/themes', async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json(
            { projects: [{ id: ID(1), slugSuffix: 'themes' }] },
            { status: 202 }
          );
        })
      );
      return bodies;
    };

    it('preselects the topic of the brief and cuts one reel', async () => {
      serve(asking(true));
      const bodies = answer();
      const { container, user } = render('/studio/ki-schnitt/themes');
      expect(
        await screen.findByRole('heading', { name: 'In deinen Videos stecken zwei Themen' })
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Leben auf dem Dorf/ })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      expect(await axe(container)).toHaveNoViolations();
      await user.click(screen.getByRole('button', { name: 'Reel schneiden' }));
      await waitFor(() => expect(bodies).toEqual([{ themeIds: ['t1'], together: false }]));
    });

    it('names a clip that could not be read', async () => {
      serve({
        ...asking(true),
        skippedClips: [{ clipId: 'c1', reason: 'Die Datei lässt sich nicht lesen.' }],
      });
      render('/studio/ki-schnitt/themes');
      expect(await screen.findByText(/ist nicht dabei\. Die Datei lässt/)).toHaveTextContent(
        'IMG_4411.mov'
      );
    });

    it('offers one reel per topic, or all in one', async () => {
      serve(asking(false));
      const bodies = answer();
      const { user } = render('/studio/ki-schnitt/themes');
      expect(await screen.findByRole('button', { name: 'Wähl ein Thema' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: /Leben auf dem Dorf/ }));
      await user.click(screen.getByRole('button', { name: /Weihnachtsgruß/ }));
      expect(screen.getByRole('button', { name: '2 Reels schneiden' })).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Alles in ein Reel' }));
      await waitFor(() => expect(bodies).toEqual([{ themeIds: ['t1', 't2'], together: true }]));
    });
  });

  it('opens the clips under „Material“ and keeps the cut while new files are looked at', async () => {
    serve({
      ...ready,
      status: 'analyzing',
      inputs: [...ready.inputs, { id: 'c2', mediaId: ID(8), role: 'footage', title: 'neu.mov' }],
      analysedClipIds: ['c1'],
    });
    render('/studio/ki-schnitt/ready1/material');
    expect(await screen.findByRole('tab', { name: 'Clips', selected: true })).toBeInTheDocument();
    expect(screen.getByText('neu.mov').closest('li')).toHaveTextContent('Wird angesehen …');
    expect(screen.getByRole('button', { name: 'Videos, Bilder oder Musik' })).toBeDisabled();
  });

  describe('title', () => {
    it('renames in place and gives the focus back', async () => {
      let current = ready;
      const bodies: unknown[] = [];
      server.use(
        http.get('http://localhost/api/video-ai/projects/:ref', () => HttpResponse.json(current)),
        http.patch('http://localhost/api/video-ai/projects/:id', async ({ request }) => {
          const body = (await request.json()) as { title: string };
          bodies.push(body);
          current = { ...current, ...body };
          return HttpResponse.json(current);
        })
      );
      const { container, user } = render('/studio/ki-schnitt/ready1');
      await user.click(await screen.findByRole('button', { name: 'Umbenennen' }));
      const field = screen.getByRole('textbox', { name: 'Titel' });
      expect(field).toHaveFocus();
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
      await user.clear(field);
      await user.type(field, ' Radweg Alfter {Enter}');
      expect(await screen.findByRole('heading', { level: 1, name: 'Radweg Alfter' })).toBeVisible();
      expect(bodies).toEqual([{ title: 'Radweg Alfter' }]);
      expect(screen.getByRole('button', { name: 'Umbenennen' })).toHaveFocus();
    });

    it('keeps the typed title when saving fails, and Escape drops it', async () => {
      serve(ready);
      server.use(
        http.patch('http://localhost/api/video-ai/projects/:id', () =>
          HttpResponse.json({ error: 'Gibt es nicht mehr.' }, { status: 404 })
        )
      );
      const { user } = render('/studio/ki-schnitt/ready1');
      await user.click(await screen.findByRole('button', { name: 'Umbenennen' }));
      await user.keyboard('Neu{Enter}');
      const field = screen.getByRole('textbox', { name: 'Titel' });
      await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
      expect(field).toHaveValue('Neu');
      await user.keyboard('{Escape}');
      expect(screen.getByRole('heading', { level: 1, name: ready.title })).toBeVisible();
    });
  });

  it('shows a saved change when the page is open under the uuid', async () => {
    serve(ready);
    server.use(
      http.post('http://localhost/api/video-ai/projects/:id/ops', () =>
        HttpResponse.json({ ...ready, version: 3, edl: { ...ready.edl, overlays: [] } })
      )
    );
    const { user } = render(`/studio/ki-schnitt/${ready.id}`);
    await user.click(await screen.findByRole('tab', { name: 'Stil' }));
    expect(screen.getByRole('radio', { name: 'Immer' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Aus' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Aus' })).toBeChecked());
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

    const renderCalls = () => {
      const bodies: unknown[] = [];
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/renders', async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json(renderDto({}), { status: 202 });
        }),
        http.patch(
          'http://localhost/api/video-ai/projects/:id/renders/:renderId',
          async ({ request }) => {
            bodies.push(await request.json());
            return HttpResponse.json(renderDto({ status: 'ready' }));
          }
        )
      );
      return bodies;
    };

    it('„Fertig“ starts the video of this version and leads to „Teilen“', async () => {
      serve(withRender(null));
      const bodies = renderCalls();
      const { user } = render('/studio/ki-schnitt/ready1');
      await user.click(await screen.findByRole('button', { name: 'Fertig' }));
      expect(await screen.findByRole('button', { name: 'Video erstellen' })).toBeInTheDocument();
      expect(bodies).toEqual([{ version: 2 }]);
    });

    it('lets the person edit the texts while the video is written, and shows how far it is', async () => {
      serve(
        withRender({ status: 'rendering', progress: 42, postTexts: { instagram: 'Insta-Text' } })
      );
      const bodies = renderCalls();
      const { container, user } = render('/studio/ki-schnitt/ready1/teilen');
      expect(
        await screen.findByRole('progressbar', { name: 'Video wird erstellt' })
      ).toHaveAttribute('aria-valuenow', '42');
      expect(screen.queryByRole('link', { name: 'Video herunterladen' })).toBeNull();
      const field = screen.getByRole('textbox', { name: 'Post-Text für Instagram' });
      expect(field).toHaveValue('Insta-Text');
      expect(await axe(container)).toHaveNoViolations();
      await user.type(field, '!');
      await user.click(screen.getByRole('button', { name: 'Bluesky' }));
      await waitFor(() => expect(bodies).toEqual([{ postTexts: { instagram: 'Insta-Text!' } }]));
      expect(screen.getByRole('textbox', { name: 'Post-Text für Bluesky' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Instagram' }));
      expect(screen.getByRole('textbox')).toHaveValue('Insta-Text!');
    });

    it('offers the finished video, everything as ZIP and the text to copy', async () => {
      serve(
        withRender({
          status: 'ready',
          videoShareToken: 'v'.repeat(8),
          coverShareToken: 'c'.repeat(8),
          postTexts: { instagram: 'Insta-Text' },
        })
      );
      const { container, user } = render('/studio/ki-schnitt/ready1/teilen');
      expect(await screen.findByRole('link', { name: 'Video herunterladen' })).toHaveAttribute(
        'href',
        expect.stringContaining('/share/vvvvvvvv/download')
      );
      expect(screen.getByRole('link', { name: 'Alles als ZIP' })).toHaveAttribute(
        'href',
        expect.stringContaining(`/video-ai/projects/${ready.id}/renders/${ID(7)}/zip`)
      );
      expect(screen.getByLabelText('Fertiges Video')).toHaveAttribute(
        'poster',
        expect.stringContaining('/share/cccccccc/preview?w=800')
      );
      await user.click(screen.getByRole('button', { name: 'Kopieren' }));
      expect(await screen.findByRole('button', { name: 'Kopiert' })).toBeInTheDocument();
      expect(await navigator.clipboard.readText()).toBe('Insta-Text');
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
    });

    it('says that the finished video is the old one once the cut changed', async () => {
      serve(
        videoAiProjectDtoSchema.parse({
          ...ready,
          renders: [renderDto({ version: 1, status: 'ready', videoShareToken: 'o'.repeat(8) })],
        })
      );
      const bodies = renderCalls();
      const { user } = render('/studio/ki-schnitt/ready1/teilen');
      expect(await screen.findByText(/Du hast den Schnitt geändert/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Altes Video herunterladen' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Neu erstellen' }));
      await waitFor(() => expect(bodies).toEqual([{ version: 2 }]));
    });

    it('shows the failure sentence from the server and offers another try', async () => {
      serve(withRender({ status: 'failed', error: 'Der Server hat das Video nicht geschafft.' }));
      render('/studio/ki-schnitt/ready1/teilen');
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Der Server hat das Video nicht geschafft.'
      );
      expect(screen.getByRole('button', { name: 'Neu erstellen' })).toBeEnabled();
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
      expect(screen.getByRole('link', { name: 'Zu den Vorschlägen' })).toHaveAttribute(
        'href',
        `/studio/ki-schnitt/${PARENT}`
      );
    });

    it('shows no pager on a project without a parent', async () => {
      serve(ready);
      render('/studio/ki-schnitt/ready1');
      await screen.findByRole('region', { name: 'Szenen' });
      expect(screen.queryByRole('navigation', { name: /Clips/ })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Alle Schnitte' })).toBeInTheDocument();
      expect(screen.queryByLabelText('Einschätzung der KI')).not.toBeInTheDocument();
    });
  });
});
