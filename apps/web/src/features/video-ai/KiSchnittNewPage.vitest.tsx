import { type VideoAiProjectListItem, videoAiProjectListItemSchema } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor, within } from '../../test-utils';

import KiSchnittNewPage from './KiSchnittNewPage';

const seconds = vi.hoisted(() => ({ value: 30 }));
vi.mock('@/utils/resumableMediaUpload', () => ({
  uploadToMediathekResumable: (file: File) =>
    file.name.startsWith('kaputt')
      ? Promise.reject(new Error('Die Verbindung ist abgerissen.'))
      : Promise.resolve({
          mediaId: `00000000-0000-4000-8000-0000000000${file.name.replace(/\..*|\D/g, '').padStart(2, '0')}`,
          mediaType: file.type.startsWith('audio/') ? 'audio' : 'video',
          title: file.name,
          durationSeconds: seconds.value,
        }),
}));

const ID = '00000000-0000-4000-8000-000000000001';
const video = (name: string) => new File(['x'], name, { type: 'video/mp4' });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
});
beforeEach(() => {
  seconds.value = 30;
});

function serveList(projects: VideoAiProjectListItem[]) {
  const parsed = projects.map((p) => videoAiProjectListItemSchema.parse(p));
  server.use(
    http.get('http://localhost/api/video-ai/projects', () =>
      HttpResponse.json({ projects: parsed })
    )
  );
}

function serveCreate() {
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.post('http://localhost/api/video-ai/projects', async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ id: ID, slugSuffix: 'a1' }, { status: 202 });
    })
  );
  return bodies;
}

const start = (state?: unknown) =>
  renderWithProviders(<KiSchnittNewPage />, {
    route: state ? { pathname: '/studio/ki-schnitt', state } : '/studio/ki-schnitt',
  });
const picker = () => screen.getByTestId<HTMLInputElement>('material-input');

describe('KiSchnittNewPage', () => {
  it('lists earlier cuts: running as a bar, finished with length, waiting for an answer', async () => {
    const createdAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const row = (n: number, over: Partial<VideoAiProjectListItem>) => ({
      id: ID.replace(/1$/, String(n)),
      slugSuffix: `a${n}`,
      title: `Schnitt ${n}`,
      status: 'ready' as const,
      createdAt,
      ...over,
    });
    serveList([
      row(1, { status: 'cutting' }),
      row(2, { seconds: 65, stillRef: 'c1.s1' }),
      row(3, { needsAnswer: true }),
      row(4, { status: 'failed' }),
    ]);
    const { container } = start();
    const card = async (n: number) =>
      (await screen.findByRole('link', { name: new RegExp(`Schnitt ${n}`) })).closest('li')!;
    expect(
      within(await card(1)).getByRole('progressbar', { name: 'Fortschritt von „Schnitt 1“' })
    ).toHaveAttribute('aria-valuetext', 'Wird geschnitten');
    expect(await card(2)).toHaveTextContent('1:05 · vor 2 Std.');
    expect(within(await card(3)).getByText('Wartet auf deine Antwort')).toBeInTheDocument();
    expect(within(await card(4)).getByText('Hat nicht geklappt')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('uploads at once and sends topic, names and length', async () => {
    serveList([]);
    const bodies = serveCreate();
    const { container, user } = start();
    await user.upload(picker(), [video('IMG_1.mp4'), video('IMG_2.mp4')]);
    expect(await screen.findByRole('heading', { name: '2 Videos' })).toBeInTheDocument();
    const go = screen.getByRole('button', { name: 'Schnitt starten' });
    await waitFor(() => expect(go).toBeEnabled());
    expect(screen.getByText('1 Baum')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Worum geht’s?' }), 'Radweg');
    await user.type(screen.getByRole('textbox', { name: 'Namen und Orte' }), 'Alfter, Bornheim');
    await user.click(screen.getByRole('button', { name: '60 s' }));
    expect(screen.getByRole('button', { name: '60 s' })).toHaveAttribute('aria-pressed', 'true');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(go);
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      inputs: [
        { mediaId: '00000000-0000-4000-8000-000000000001', role: 'footage' },
        { mediaId: '00000000-0000-4000-8000-000000000002', role: 'footage' },
      ],
      topic: 'Radweg',
      keyterms: ['Alfter', 'Bornheim'],
      targetSeconds: 60,
    });
  });

  it('recognises one long recording and searches it for clips', async () => {
    serveList([]);
    seconds.value = 40 * 60;
    const bodies = serveCreate();
    const { user } = start();
    await user.upload(picker(), video('rede1.mp4'));
    const go = await screen.findByRole('button', { name: 'Clips finden' });
    expect(screen.queryByRole('group', { name: 'Länge' })).toBeNull();
    await waitFor(() => expect(go).toBeEnabled());
    await user.click(go);
    await waitFor(() => expect(bodies[0]).toMatchObject({ mode: 'highlights' }));
  });

  it('names a limit only once it is exceeded', async () => {
    serveList([]);
    seconds.value = 8 * 60;
    const { user } = start();
    expect(screen.queryByText(/möglich sind/)).toBeNull();
    await user.upload(picker(), [video('a1.mp4'), video('a2.mp4')]);
    expect(await screen.findByText(/Zusammen sind das 16 Minuten/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Schnitt starten' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'a2.mp4 entfernen' }));
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Schnitt starten' })).toBeEnabled()
    );
  });

  it('goes on uploading when one file fails', async () => {
    serveList([]);
    const { user } = start();
    await user.upload(picker(), [video('kaputt1.mp4'), video('gut2.mp4')]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Die Verbindung ist abgerissen.');
    expect(screen.getByRole('button', { name: 'Schnitt starten' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'kaputt1.mp4 entfernen' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Schnitt starten' })).toBeEnabled()
    );
  });

  it('keeps the files when the person goes back to the start', async () => {
    serveList([]);
    const { user } = start();
    await user.upload(picker(), video('IMG_1.mp4'));
    await user.click(await screen.findByRole('button', { name: 'Zurück' }));
    await user.click(screen.getByRole('button', { name: 'Weiter mit deiner Datei' }));
    expect(screen.getByRole('heading', { name: '1 Video' })).toBeInTheDocument();
  });

  it('says which name is too long before anything is sent', async () => {
    serveList([]);
    const bodies = serveCreate();
    const { user } = start();
    await user.upload(picker(), video('IMG_1.mp4'));
    const field = await screen.findByRole('textbox', { name: 'Namen und Orte' });
    await user.type(field, `Alfter, ${'x'.repeat(41)}`);
    const go = screen.getByRole('button', { name: 'Schnitt starten' });
    await waitFor(() => expect(go).toBeEnabled());
    await user.click(go);
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription(/ist zu lang/);
    expect(bodies).toEqual([]);
  });

  it('starts again from the files of a failed cut and trashes the old one', async () => {
    serveList([]);
    const bodies = serveCreate();
    const removed: string[] = [];
    server.use(
      http.delete('http://localhost/api/video-ai/projects/:id', ({ params }) => {
        removed.push(String(params.id));
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = start({
      changeMaterialOf: {
        id: ID,
        slugSuffix: 'old1',
        title: 'Alt',
        status: 'failed',
        error: null,
        brief: { title: 'Alt', format: '9:16', style: 'talking-head-dynamisch', topic: 'Radweg' },
        inputs: [{ id: 'c1', mediaId: ID, role: 'footage', title: 'alt.mov', durationSeconds: 30 }],
        warnings: [],
        version: null,
        edl: null,
        versions: [],
        omitted: [],
        rationale: null,
        handedOff: false,
        createdAt: '2026-11-18T09:00:00.000Z',
      },
    });
    expect(screen.getByRole('textbox', { name: 'Worum geht’s?' })).toHaveValue('Radweg');
    await user.click(screen.getByRole('button', { name: 'Schnitt starten' }));
    await waitFor(() => expect(removed).toEqual([ID]));
    expect(bodies[0]).toMatchObject({ inputs: [{ mediaId: ID, role: 'footage' }] });
  });
});
