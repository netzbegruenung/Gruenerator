import {
  type VideoAiHookTitleVariant,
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
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor, within } from '../../test-utils';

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
    const panel = (await screen.findByText('Wartet auf den Start …')).parentElement;
    expect(retries).toBe(1);
    await waitFor(() => expect(panel).toHaveFocus());
    expect(await axe(container)).toHaveNoViolations();
    expect(
      await screen.findByRole('heading', { name: 'Was soll anders werden?' }, { timeout: 8000 })
    ).toBeInTheDocument();
  }, 12000);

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
      await user.click(await screen.findByRole('button', { name: 'Titel ändern' }));
      const field = screen.getByRole('textbox', { name: 'Titel' });
      expect(field).toHaveFocus();
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
      await user.clear(field);
      await user.keyboard('{Enter}');
      expect(await screen.findByText('Gib dem KI-Schnitt einen Titel.')).toBeInTheDocument();
      expect(field).toHaveAttribute('aria-invalid', 'true');
      await user.type(field, ' Radweg Alfter {Enter}');
      expect(await screen.findByRole('heading', { level: 1, name: 'Radweg Alfter' })).toBeVisible();
      expect(bodies).toEqual([{ title: 'Radweg Alfter' }]);
      expect(screen.getByRole('button', { name: 'Titel ändern' })).toHaveFocus();
    });

    it('keeps the typed title when saving fails, and Escape drops it', async () => {
      serve(ready);
      server.use(
        http.patch('http://localhost/api/video-ai/projects/:id', () =>
          HttpResponse.json({ error: 'Gibt es nicht mehr.' }, { status: 404 })
        )
      );
      const { user } = render('/studio/ki-schnitt/ready1');
      await user.click(await screen.findByRole('button', { name: 'Titel ändern' }));
      await user.keyboard('Neu{Enter}');
      expect(await screen.findByText('Gibt es nicht mehr.')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Titel' })).toHaveValue('Neu');
      await user.keyboard('{Escape}');
      expect(screen.getByRole('heading', { level: 1, name: ready.title })).toBeVisible();
    });
  });

  describe('correction', () => {
    it('comes right after the preview and shows progress and the reply on the page', async () => {
      serve(ready);
      const bodies: unknown[] = [];
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/revise', async ({ request }) => {
          bodies.push(await request.json());
          await gate;
          return HttpResponse.json({
            project: { ...ready, version: 3 },
            reply: 'Der Satz ist raus. Das Logo ging nicht.',
          });
        })
      );
      const { container, user } = render('/studio/ki-schnitt/ready1');
      const field = await screen.findByRole('textbox', { name: 'Was soll anders werden?' });
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(
        'Was soll anders werden?'
      );
      const send = screen.getByRole('button', { name: /Korrigieren/ });
      expect(send).toHaveAttribute('aria-disabled', 'true');
      await user.click(screen.getByRole('button', { name: 'Stelle 0:00 merken' }));
      await user.type(field, 'Satz raus, Logo ans Ende');
      await user.click(send);
      expect(await screen.findByText(/arbeitet an deiner Korrektur\. Bis dahin/)).toBeVisible();
      await user.click(send);
      release();
      const reply = await screen.findByText('Der Satz ist raus. Das Logo ging nicht.', {
        selector: 'section p',
      });
      expect(reply.closest('section')).toContainElement(field);
      expect(screen.getByText('Dein Wunsch: „Satz raus, Logo ans Ende“')).toBeVisible();
      expect(field).toHaveValue('');
      expect(send).toHaveFocus();
      expect(bodies).toEqual([
        { baseVersion: 2, feedback: 'Satz raus, Logo ans Ende', times: [0] },
      ]);
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
    });

    it('keeps the wish when the round fails', async () => {
      serve(ready);
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/revise', () =>
          HttpResponse.json({ error: 'Gerade ist viel los.' }, { status: 503 })
        )
      );
      const { user } = render('/studio/ki-schnitt/ready1');
      const field = await screen.findByRole('textbox', { name: 'Was soll anders werden?' });
      await user.type(field, 'Intro kürzer');
      await user.click(screen.getByRole('button', { name: /Korrigieren/ }));
      expect(
        await screen.findByText('Gerade ist viel los.', { selector: 'section p' })
      ).toBeVisible();
      expect(field).toHaveValue('Intro kürzer');
    });
  });

  describe('captions', () => {
    const OLD: [string, string][] = [
      ['c1.s5', 'Wir in Alfta wollen Radwege.'],
      ['c1.s6', 'Und zwar jetzt.'],
      ['c1.s7', 'Bornhaim macht mit.'],
    ];
    const sentence = (n: number, of = 3) =>
      screen.findByRole('textbox', { name: `Satz ${n} von ${of}` });
    /** Answers with the next version after the given one, and records the bodies. */
    const serveOps = () => {
      const bodies: { baseVersion: number; ops: { unitId: string }[] }[] = [];
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/ops', async ({ request }) => {
          const body = (await request.json()) as (typeof bodies)[number];
          bodies.push(body);
          return HttpResponse.json({ ...ready, version: body.baseVersion + 1 });
        })
      );
      return bodies;
    };

    it('saves several edited sentences as one version', async () => {
      serve(ready);
      serveTimelines({
        2: OLD,
        3: [['c1.s5', 'Wir in Alfter wollen Radwege.'], OLD[1]!, ['c1.s7', 'Bornheim macht mit.']],
      });
      const bodies = serveOps();
      const { container, user } = render('/studio/ki-schnitt/ready1');
      const first = await sentence(1);
      expect(first).toHaveValue('Wir in Alfta wollen Radwege.');
      const save = screen.getByRole('button', { name: 'Untertitel speichern' });
      expect(save).toHaveAttribute('aria-disabled', 'true');
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
      await user.clear(first);
      await user.type(first, 'Wir in Alfter  wollen Radwege.');
      const third = await sentence(3);
      await user.clear(third);
      await user.type(third, 'Bornheim macht mit.');
      expect(screen.getByText(/noch nicht gespeichert/)).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Untertitel speichern (2)' }));
      expect(await screen.findByText('Untertitel gespeichert.')).toBeInTheDocument();
      expect(bodies).toEqual([
        {
          baseVersion: 2,
          ops: [
            {
              kind: 'correct_caption',
              unitId: 'c1.s5',
              from: 'Wir in Alfta wollen Radwege.',
              to: 'Wir in Alfter wollen Radwege.',
            },
            {
              kind: 'correct_caption',
              unitId: 'c1.s7',
              from: 'Bornhaim macht mit.',
              to: 'Bornheim macht mit.',
            },
          ],
        },
      ]);
      expect(await sentence(1)).toHaveValue('Wir in Alfter wollen Radwege.');
      expect(screen.getByRole('button', { name: 'Untertitel speichern' })).toHaveFocus();
      expect(screen.queryByText(/noch nicht gespeichert/)).not.toBeInTheDocument();
    });

    it('refuses an empty sentence, Escape brings the text back', async () => {
      serve(ready);
      serveTimelines({ 2: OLD });
      const bodies = serveOps();
      const { container, user } = render('/studio/ki-schnitt/ready1');
      const second = await sentence(2);
      await user.clear(second);
      await user.click(screen.getByRole('button', { name: 'Untertitel speichern (1)' }));
      expect(second).toHaveFocus();
      expect(second).toHaveAccessibleDescription(/darf nicht leer sein/);
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
      await user.keyboard('{Escape}');
      expect(second).toHaveValue('Und zwar jetzt.');
      expect(bodies).toEqual([]);
    });

    it('keeps the edits through an error, a refetch and a new version', async () => {
      let current: VideoAiProjectDto = ready;
      let gets = 0;
      server.use(
        http.get('http://localhost/api/video-ai/projects/:ref', () => {
          gets += 1;
          return HttpResponse.json(current);
        }),
        http.post('http://localhost/api/video-ai/projects/:id/ops', () => {
          current = { ...ready, version: 3 };
          return HttpResponse.json({ error: 'Der Schnitt ist inzwischen neuer.' }, { status: 409 });
        })
      );
      serveTimelines({ 2: OLD, 3: [OLD[1]!, OLD[0]!] });
      const { user } = render('/studio/ki-schnitt/ready1');
      await user.type(await sentence(2), ' Los!{Enter}');
      expect(
        await screen.findByText('Der Schnitt ist inzwischen neuer.', { selector: 'form p' })
      ).toBeVisible();
      expect(gets).toBe(2);
      // Version 3 has the sentence in another place; the edit moved with it.
      expect(await sentence(1, 2)).toHaveValue('Und zwar jetzt. Los!');
      const bodies = serveOps();
      await user.click(screen.getByRole('button', { name: 'Untertitel speichern (1)' }));
      await waitFor(() =>
        expect(bodies).toEqual([
          {
            baseVersion: 3,
            ops: [
              {
                kind: 'correct_caption',
                unitId: 'c1.s6',
                from: 'Und zwar jetzt.',
                to: 'Und zwar jetzt. Los!',
              },
            ],
          },
        ])
      );
    });

    it('waits for a running correction and then saves on its version', async () => {
      serve(ready);
      serveTimelines({ 2: OLD, 3: OLD, 4: OLD });
      const bodies = serveOps();
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.post('http://localhost/api/video-ai/projects/:id/revise', async () => {
          await gate;
          return HttpResponse.json({ project: { ...ready, version: 3 }, reply: 'Erledigt.' });
        })
      );
      const { user } = render('/studio/ki-schnitt/ready1');
      await user.type(
        await screen.findByRole('textbox', { name: 'Was soll anders werden?' }),
        'Logo ans Ende'
      );
      await user.click(screen.getByRole('button', { name: /Korrigieren/ }));
      await user.type(await sentence(2), ' Los!{Enter}');
      expect(bodies).toEqual([]);
      release();
      await waitFor(() => expect(bodies.map((b) => b.baseVersion)).toEqual([3]));
    });

    it('sends at most 20 sentences at once and keeps the rest', async () => {
      serve(ready);
      const many = Array.from({ length: 22 }, (_, i): [string, string] => [`c1.s${i}`, `Satz${i}`]);
      serveTimelines({ 2: many, 3: many });
      const bodies = serveOps();
      const { user } = render('/studio/ki-schnitt/ready1');
      await sentence(1, 22);
      for (const field of screen.getAllByRole('textbox', { name: /^Satz \d+ von 22$/ })) {
        fireEvent.change(field, { target: { value: 'Neu' } });
      }
      expect(screen.getByText(/Auf einmal gehen 20 Sätze/)).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Untertitel speichern (22)' }));
      expect(
        await screen.findByRole('button', { name: 'Untertitel speichern (2)' })
      ).toBeInTheDocument();
      expect(bodies[0]!.ops).toHaveLength(20);
    });

    it('is hidden when the server sends no unit ids', async () => {
      serve(ready);
      let served = false;
      server.use(
        http.get('http://localhost/api/video-ai/projects/:id/timeline', () => {
          served = true;
          return HttpResponse.json(timeline(2, [[null, 'Wir wollen Radwege.']]));
        })
      );
      render('/studio/ki-schnitt/ready1');
      await screen.findByRole('heading', { name: 'Rausgeschnitten' });
      await waitFor(() => expect(served).toBe(true));
      expect(screen.queryByRole('heading', { name: 'Untertitel' })).not.toBeInTheDocument();
    });
  });

  describe('left-out sentences', () => {
    it('names file and time and shows a long list only on request', async () => {
      serve({
        ...ready,
        omitted: Array.from({ length: 7 }, (_, i) => ({
          unitId: `c1.s${i + 10}`,
          text: `Weg ${i}`,
          reason: 'Versprecher',
          ...(i === 0 ? { clipTitle: 'IMG_4411.mov', start: 72.4 } : {}),
        })),
      });
      const { container, user } = render('/studio/ki-schnitt/ready1');
      const section = (await screen.findByRole('heading', { name: 'Rausgeschnitten' })).closest(
        'section'
      )!;
      expect(within(section).getByText('IMG_4411.mov, ab 1:12')).toBeVisible();
      expect(within(section).getAllByRole('listitem')).toHaveLength(5);
      const toggle = within(section).getByRole('button', { name: 'Alle anzeigen (7)' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await user.click(toggle);
      expect(within(section).getAllByRole('listitem')).toHaveLength(7);
      expect(toggle).toHaveTextContent('Weniger anzeigen');
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
    });
  });

  it('shows a saved change when the page is open under the uuid', async () => {
    serve(ready);
    server.use(
      http.post('http://localhost/api/video-ai/projects/:id/ops', () =>
        HttpResponse.json({ ...ready, version: 3, omitted: [] })
      )
    );
    const { user } = render(`/studio/ki-schnitt/${ready.id}`);
    await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Rausgeschnitten' })).not.toBeInTheDocument()
    );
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
      const editor = screen.getByRole('button', { name: 'Im Editor weiterbearbeiten' });
      expect(editor).toBeEnabled();
      expect(editor).toHaveAccessibleDescription(/Danach endet die Korrektur mit der KI/);
      expect(
        [...document.querySelectorAll('[data-slot="button"][data-variant="default"]')].map(
          (b) => b.textContent
        )
      ).toEqual(['Fertiges Video erstellen']);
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
      expect(screen.getByLabelText('Vorschau des fertigen Videos')).toHaveAttribute(
        'poster',
        expect.stringContaining('/share/cccccccc/preview?w=800')
      );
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
