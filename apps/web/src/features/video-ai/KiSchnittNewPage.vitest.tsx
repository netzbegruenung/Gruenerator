import { type VideoAiProjectListItem, videoAiProjectListItemSchema } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, within } from '../../test-utils';

import KiSchnittNewPage from './KiSchnittNewPage';

const ID = '00000000-0000-4000-8000-000000000001';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

function serveList(projects: VideoAiProjectListItem[]) {
  const parsed = projects.map((p) => videoAiProjectListItemSchema.parse(p));
  server.use(
    http.get('http://localhost/api/video-ai/projects', () =>
      HttpResponse.json({ projects: parsed })
    )
  );
}

describe('KiSchnittNewPage', () => {
  it('lists earlier projects with the running step as a bar and a relative time', async () => {
    const createdAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
    serveList([{ id: ID, slugSuffix: 'a1', title: 'Radweg', status: 'cutting', createdAt }]);
    const { container } = renderWithProviders(<KiSchnittNewPage />, {
      route: '/studio/ki-schnitt',
    });
    const row = (await screen.findByRole('link', { name: 'Radweg' })).closest('li')!;
    const bar = within(row).getByRole('progressbar', { name: 'Fortschritt von „Radweg“' });
    expect(bar).toHaveAttribute('aria-valuetext', 'Wird geschnitten');
    expect(within(row).getByText('vor 2 Std.')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows no status for a finished project and nests a cut clip under its video', async () => {
    const createdAt = '2026-11-18T09:00:00.000Z';
    const CHILD = '00000000-0000-4000-8000-000000000002';
    const ORPHAN = '00000000-0000-4000-8000-000000000003';
    serveList([
      {
        id: CHILD,
        slugSuffix: 'c1',
        title: 'Clip',
        status: 'ready',
        createdAt,
        parentProjectId: ID,
      },
      { id: ID, slugSuffix: 'a1', title: 'Langes Video', status: 'ready', createdAt },
      {
        id: ORPHAN,
        slugSuffix: 'o1',
        title: 'Clip ohne Video',
        status: 'failed',
        createdAt,
        parentProjectId: '00000000-0000-4000-8000-000000000009',
      },
    ]);
    renderWithProviders(<KiSchnittNewPage />, { route: '/studio/ki-schnitt' });
    const parentRow = (await screen.findByRole('link', { name: 'Langes Video' })).closest('li')!;
    expect(within(parentRow).queryByText('Fertig')).toBeNull();
    expect(
      within(parentRow.parentElement!).getByRole('link', { name: /Clip$/ })
    ).toBeInTheDocument();
    const orphan = screen.getByRole('link', { name: 'Clip ohne Video' }).closest('li')!;
    expect(within(orphan).getByText('Fehlgeschlagen')).toBeInTheDocument();
    const links = screen.getAllByRole('link').map((l) => l.textContent);
    expect(links.indexOf('Langes Video')).toBeLessThan(links.indexOf('↳ Clip'));
  });

  it('switches to the clips-from-a-long-video way with its own drop zone and hint', async () => {
    serveList([]);
    const { container, user } = renderWithProviders(<KiSchnittNewPage />, {
      route: '/studio/ki-schnitt',
    });
    expect(screen.getByText(/Videos auswählen oder hierher ziehen/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Aus langem Video Clips finden' }));
    expect(await screen.findByText('Bis 3 Stunden, ein Video')).toBeInTheDocument();
    expect(screen.getByText(/Langes Video auswählen/)).toBeInTheDocument();
    expect(screen.queryByText(/Videos auswählen oder hierher ziehen/)).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});
