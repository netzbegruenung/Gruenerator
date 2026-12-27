import {
  applyVideoAiOpsBodySchema,
  type VideoAiOp,
  type VideoAiProjectDto,
  videoAiProjectDtoSchema,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Announcer, ConfirmDialogProvider } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { act, fireEvent } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor, within } from '../../../test-utils';
import { getProject, projectQueryKey } from '../videoAiApi';

import { CutScreen } from './CutScreen';

const API = 'http://localhost/api/video-ai/projects/:id';
const ID = '00000000-0000-4000-8000-000000000001';
const MEDIA = '00000000-0000-4000-8000-000000000009';
const NAMES = ['Einstieg', 'Problem', 'Lösung', 'Forderung', 'Schluss', 'A', 'B', 'C', 'D'];

/** `n` scenes of two sentences each, 2 s per sentence; the last scene's second one is out. */
function project(n: number, over: Record<string, unknown> = {}): VideoAiProjectDto {
  const sentences = Array.from({ length: 2 * n }, (_, i) => {
    const out = i === 2 * n - 1 && n > 1;
    return {
      unitId: `c1.s${i + 1}`,
      clipId: 'c1',
      text: `satz ${i + 1}`,
      caption: `Satz ${i + 1}.`,
      outStart: out ? null : 2 * i,
      outEnd: out ? null : 2 * i + 2,
      reason: out ? 'Doppelt gesagt' : null,
      takes: i === 0 ? ['c1.s99'] : [],
    };
  });
  return videoAiProjectDtoSchema.parse({
    id: ID,
    slugSuffix: 'ready1',
    title: 'Queer leben auf dem Dorf',
    status: 'ready',
    error: null,
    brief: { title: 'x', format: '9:16', style: 'talking-head-dynamisch' },
    inputs: [
      { id: 'c1', mediaId: MEDIA, role: 'footage', title: 'IMG_1.mov' },
      { id: 'a1', mediaId: MEDIA, role: 'image', title: 'Plakat.png' },
    ],
    warnings: [],
    version: 2,
    edl: {
      version: 1,
      format: '9:16',
      segments: sentences.filter((s) => s.outStart !== null).map((s) => ({ unitId: s.unitId })),
      captions: { enabled: true, template: 'tanne' },
      overlays: [{ kind: 'logo', placement: 'ecke' }],
      music: null,
      scenes: Array.from({ length: n }, (_, i) => ({
        id: `s${i + 1}`,
        name: NAMES[i],
        unitIds: [`c1.s${2 * i + 1}`, `c1.s${2 * i + 2}`],
      })),
    },
    versions: [
      { version: 1, summary: 'Erster Schnitt', createdAt: '2026-12-26T09:00:00.000Z', base: null },
      { version: 2, summary: 'Kürzer', createdAt: '2026-12-26T09:01:00.000Z', base: 1 },
    ],
    sentences,
    conversation: [
      {
        version: 2,
        sceneId: null,
        feedback: 'Mach es kürzer',
        reply: 'Zwei Sätze sind raus.',
        changes: [
          { id: 'v2-1', label: 'Satz 7 raus', active: true },
          { id: 'v2-2', label: 'Logo weg', active: false },
        ],
      },
    ],
    omitted: [],
    rationale: null,
    handedOff: false,
    createdAt: '2026-12-26T09:00:00.000Z',
    ...over,
  });
}

function Page({ initial }: { initial: VideoAiProjectDto }) {
  const { data } = useQuery({
    queryKey: projectQueryKey(initial.slugSuffix),
    queryFn: () => getProject(initial.slugSuffix),
    initialData: initial,
    staleTime: Infinity,
  });
  return data ? <CutScreen project={data} /> : null;
}

function render(initial: VideoAiProjectDto) {
  server.use(http.get(API, () => HttpResponse.json(initial)));
  return renderWithProviders(
    <ConfirmDialogProvider>
      <Announcer />
      <Page initial={initial} />
    </ConfirmDialogProvider>,
    { route: '/studio/ki-schnitt/ready1' }
  );
}

/** Every ops call of a test, answered with the unchanged project. */
function recordOps(answer: VideoAiProjectDto) {
  const calls: VideoAiOp[][] = [];
  server.use(
    http.post(`${API}/ops`, async ({ request }) => {
      calls.push(((await request.json()) as { ops: VideoAiOp[] }).ops);
      return HttpResponse.json(answer);
    })
  );
  return calls;
}

/** What the embedded player would send. */
function fromPlayer(data: Record<string, unknown>) {
  const frame = screen.getByTitle<HTMLIFrameElement>(/^Vorschau von/);
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin: window.location.origin,
        source: frame.contentWindow,
      })
    );
  });
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  Element.prototype.scrollIntoView = vi.fn();
});
let width = 1200;
beforeEach(() => {
  width = 1200;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => width,
  });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
});

describe('CutScreen', () => {
  it.each([1, 2, 5, 9])(
    'shows %i scenes with one large card and passes axe',
    async (n) => {
      const { container } = render(project(n));
      const stage = screen.getByRole('region', { name: 'Szenen' });
      expect(within(stage).getByRole('button', { name: 'Einstieg bearbeiten' })).toBeVisible();
      expect(within(stage).queryAllByRole('button', { name: / \d:\d\d$/ }).length).toBe(n - 1);
      expect(await axe(container, { iframes: false })).toHaveNoViolations();
    },
    20000
  );

  it('passes axe on a phone and with an open scene', async () => {
    width = 390;
    const { container, user } = render(project(5));
    expect(await axe(container, { iframes: false })).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Einstieg bearbeiten' }));
    await user.click(screen.getByRole('button', { name: 'Satz 1.' }));
    expect(await axe(container, { iframes: false })).toHaveNoViolations();
  }, 20000);

  it('follows playback to the next scene without reloading the player', () => {
    render(project(3));
    const frame = screen.getByTitle(/^Vorschau von/);
    const src = frame.getAttribute('src');
    fromPlayer({ type: 'videoai:time', seconds: 4.5 });
    expect(screen.getByRole('button', { name: 'Problem bearbeiten' })).toBeVisible();
    expect(screen.getByText('0:04 / 0:10')).toBeVisible();
    expect(screen.getByTitle(/^Vorschau von/)).toBe(frame);
    expect(frame).toHaveAttribute('src', src);
  });

  it('shows a still until the player is up, then makes up for an early jump', async () => {
    const { container, user } = render(project(3));
    const frame = screen.getByTitle<HTMLIFrameElement>(/^Vorschau von/);
    const cover = () => container.querySelector('iframe ~ img');
    expect(cover()).toHaveAttribute('src', expect.stringContaining('/stills/c1.s1'));
    await user.click(screen.getByRole('button', { name: /^Problem / }));
    if (!frame.contentWindow) throw new Error('no frame window');
    const posted = vi.spyOn(frame.contentWindow, 'postMessage');
    fromPlayer({ type: 'videoai:state', playing: false, version: 2 });
    expect(cover()).toBeNull();
    expect(posted).toHaveBeenCalledWith({ type: 'videoai:seek', seconds: 4 }, expect.anything());
  });

  it('names the open scene in the header of a phone and leads back', async () => {
    width = 390;
    const { user } = render(project(3));
    await user.click(screen.getByRole('button', { name: 'Einstieg bearbeiten' }));
    expect(screen.getByRole('heading', { name: /^Einstieg/ })).toBeVisible();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Queer leben auf dem Dorf' })
    ).toBeNull();
  });

  it('jumps on a narrow card and opens on the large one', async () => {
    const { user } = render(project(3));
    await user.click(screen.getByRole('button', { name: /^Lösung \d/ }));
    await user.click(screen.getByRole('button', { name: 'Lösung bearbeiten' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Lösung' })).toBeVisible();
    expect(screen.getByText('Doppelt gesagt')).toBeVisible();
    expect(screen.queryByText('Satz 1.')).not.toBeInTheDocument();
  });

  it('sends the hand changes of a sentence and a scene', async () => {
    const initial = project(3);
    const calls = recordOps(initial);
    const { user } = render(initial);
    await user.click(screen.getByRole('button', { name: 'Einstieg bearbeiten' }));
    await user.click(screen.getByRole('button', { name: 'Satz 2.' }));
    expect(screen.getByRole('button', { name: 'Später' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Früher' }));
    await user.click(screen.getByRole('button', { name: 'Ändern' }));
    const field = screen.getByRole('textbox', { name: 'Satz bearbeiten' });
    await user.clear(field);
    await user.type(field, 'Neu.{Enter}');
    await user.click(screen.getByRole('button', { name: 'Raus' }));
    await user.click(screen.getByRole('button', { name: 'Szene später' }));
    await user.click(screen.getByRole('button', { name: 'Szene raus' }));
    await waitFor(() =>
      expect(calls).toEqual([
        [{ kind: 'move_unit', unitId: 'c1.s2', direction: 'earlier' }],
        [{ kind: 'correct_caption', unitId: 'c1.s2', from: 'Satz 2.', to: 'Neu.' }],
        [{ kind: 'remove_segment', unitId: 'c1.s2' }],
        [{ kind: 'move_scene', sceneId: 's1', direction: 'later' }],
        [{ kind: 'set_scene_enabled', sceneId: 's1', enabled: false }],
      ])
    );
  });

  it('sends a wish with the open scene as its scope', async () => {
    const initial = project(3);
    const bodies: unknown[] = [];
    server.use(
      http.post(`${API}/revise`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ project: initial, reply: 'Kürzer geht es nicht.' });
      })
    );
    const { user } = render(initial);
    expect(screen.getByText('Ganzes Reel')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Einstieg bearbeiten' }));
    expect(screen.getByText('Nur Einstieg')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Kürzer' }));
    await user.click(screen.getByRole('button', { name: 'Senden' }));
    await waitFor(() =>
      expect(bodies).toEqual([{ baseVersion: 2, feedback: 'Kürzer', sceneId: 's1', times: [] }])
    );
    expect((await screen.findAllByText('Kürzer geht es nicht.')).length).toBeGreaterThan(0);
  });

  it('takes one change back and puts another on again', async () => {
    const initial = project(2);
    const calls: unknown[] = [];
    server.use(
      http.post(`${API}/changes/:changeId`, async ({ request, params }) => {
        calls.push([params.changeId, await request.json()]);
        return HttpResponse.json(initial);
      })
    );
    const { user } = render(initial);
    await user.click(screen.getByRole('button', { name: 'Zurück: Satz 7 raus' }));
    await user.click(screen.getByRole('button', { name: 'Wieder an: Logo weg' }));
    await waitFor(() =>
      expect(calls).toEqual([
        ['v2-1', { baseVersion: 2, active: false }],
        ['v2-2', { baseVersion: 2, active: true }],
      ])
    );
  });

  it('undoes to the version the current one came from, and redoes', async () => {
    const chosen: string[] = [];
    server.use(
      http.post(`${API}/versions/:version/select`, ({ params }) => {
        chosen.push(String(params.version));
        return HttpResponse.json(project(2, { version: Number(params.version) }));
      })
    );
    const { user } = render(project(2));
    expect(screen.getByRole('button', { name: 'Wiederholen' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Wiederholen' })).toHaveAttribute(
        'aria-disabled',
        'false'
      )
    );
    await user.click(screen.getByRole('button', { name: 'Wiederholen' }));
    await waitFor(() => expect(chosen).toEqual(['1', '2']));
  });

  it('changes title, captions and logo in the style tab', async () => {
    const initial = project(2);
    const calls = recordOps(initial);
    const { user } = render(initial);
    await user.click(screen.getByRole('tab', { name: 'Stil' }));
    await user.type(screen.getByRole('textbox', { name: 'Titel am Anfang' }), 'Hallo{Enter}');
    fireEvent.click(screen.getByRole('radio', { name: 'Schatten' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Nur am Ende' }));
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[0][0]).toMatchObject({ kind: 'add_overlay', overlay: { text: 'Hallo' } });
    expect(calls[1]).toEqual([{ kind: 'set_captions', enabled: true, template: 'schatten' }]);
    expect(calls[2]).toEqual([{ kind: 'set_logo', mode: 'ende' }]);
  });

  it('lists the files and puts an unused picture in', async () => {
    const initial = project(2);
    const calls = recordOps(initial);
    const { user } = render(initial);
    await user.click(screen.getByRole('tab', { name: 'Clips' }));
    expect(screen.getByText('1 Stelle im Schnitt')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Dazu: Plakat.png' }));
    await waitFor(() =>
      expect(calls[0]?.[0]).toMatchObject({
        kind: 'add_overlay',
        overlay: { kind: 'asset', assetId: 'a1', atUnit: 'c1.s1' },
      })
    );
  });

  it('puts every sentence of an unused clip in with one change', async () => {
    const base = project(2);
    const unitIds = Array.from({ length: 45 }, (_, i) => `c2.s${i + 1}`);
    const initial = project(2, {
      inputs: [...base.inputs, { id: 'c2', mediaId: MEDIA, role: 'footage', title: 'Lang.mov' }],
      sentences: [
        ...(base.sentences ?? []),
        ...unitIds.map((unitId) => ({
          unitId,
          clipId: 'c2',
          text: unitId,
          caption: unitId,
          outStart: null,
          outEnd: null,
          reason: null,
          takes: [],
        })),
      ],
    });
    const calls = recordOps(initial);
    const { user } = render(initial);
    await user.click(screen.getByRole('tab', { name: 'Clips' }));
    await user.click(screen.getByRole('button', { name: 'Dazu: Lang.mov' }));
    await waitFor(() =>
      expect(calls).toEqual([
        unitIds.map((unitId) => ({ kind: 'restore_unit', unitId, ownScene: true })),
      ])
    );
    expect(applyVideoAiOpsBodySchema.safeParse({ baseVersion: 2, ops: calls[0] }).success).toBe(
      true
    );
  });

  it('refuses an eleventh video before it is uploaded', async () => {
    const base = project(2);
    const clips = Array.from({ length: 10 }, (_, i) => ({
      id: `c${i + 1}`,
      mediaId: MEDIA,
      role: 'footage',
      title: `${i}.mov`,
    }));
    const { user } = render(project(2, { inputs: [...clips, base.inputs[1]] }));
    await user.click(screen.getByRole('tab', { name: 'Clips' }));
    const error = vi.spyOn(toast, 'error').mockReturnValue('');
    await user.upload(
      screen.getByTestId('material-input'),
      new File(['x'], 'elf.mp4', { type: 'video/mp4' })
    );
    expect(error).toHaveBeenCalledWith('Höchstens 10 Videos pro KI-Schnitt, 10 sind schon drin.');
    expect(screen.queryByText(/elf\.mp4/)).toBeNull();
    error.mockRestore();
  });

  it('points out words that may be misheard', async () => {
    const base = project(1);
    const { user } = render(
      project(1, {
        sentences: (base.sentences ?? []).map((s, i) =>
          i === 0 ? { ...s, caption: 'Kreis für Kreis', doubtful: [2] } : s
        ),
      })
    );
    await user.click(await screen.findByRole('button', { name: /^Einstieg/ }));
    expect(await screen.findByText('Gepunktet')).toBeInTheDocument();
    // The word comes twice, only the second one was unclear.
    expect(screen.getAllByText('(vielleicht falsch gehört)')).toHaveLength(1);
  });

  it('asks for no picture of a clip nobody looked at yet', async () => {
    const { container, user } = render(project(2, { analysedClipIds: [] }));
    await user.click(screen.getByRole('tab', { name: 'Clips' }));
    expect(container.querySelector('[role=tabpanel] img')).toBeNull();
  });

  it('asks once before changing a cut that also lives in the editor', async () => {
    const initial = project(2, { handedOff: true });
    const calls = recordOps(initial);
    const { user } = render(initial);
    await user.click(screen.getByRole('tab', { name: 'Stil' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Aus' }));
    await user.click(await screen.findByRole('button', { name: 'Weiterschneiden' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.click(screen.getByRole('radio', { name: 'Nur am Ende' }));
    await waitFor(() => expect(calls).toHaveLength(2));
  });
});
