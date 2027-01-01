import { type RecentItem } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { useOpenReelStore } from '../subtitler/openReelStore';

import { RecentItemMenu } from './RecentItemMenu';

import { renderWithProviders, screen, waitFor } from '@/test-utils';

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

const item = (over: Partial<RecentItem>): RecentItem => ({
  kind: 'video',
  id: 'v1',
  title: 'Mein Video',
  date: '2026-12-28T10:00:00.000Z',
  href: '/studio/video?project=v1',
  isOwner: true,
  subtype: 'reel',
  ...over,
});

const editorVideo = item({ href: '/studio/videoeditor/neuer-name-abc234', subtype: 'video' });

async function removeFrom(route: string, recent: RecentItem) {
  let deleted = false;
  const onDelete = () => {
    deleted = true;
    return HttpResponse.json({ success: true, trashed: true });
  };
  server.use(
    http.delete('http://localhost/api/subtitler/projects/v1', onDelete),
    http.delete('http://localhost/api/video-projects/v1', onDelete)
  );
  const { user } = renderWithProviders(
    <>
      <RecentItemMenu item={recent} />
      <LocationProbe />
    </>,
    { route }
  );
  await user.click(await screen.findByRole('menuitem', { name: 'Löschen' }));
  await waitFor(() => expect(deleted).toBe(true));
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});
beforeEach(() => useOpenReelStore.setState({ projectId: null }));
afterEach(() => useOpenReelStore.setState({ projectId: null }));

describe('RecentItemMenu: deleting a video', () => {
  it('leaves the editor of the open reel', async () => {
    useOpenReelStore.setState({ projectId: 'v1' });
    await removeFrom('/studio/video', item({}));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/workplace'));
  });

  it('leaves the Video Editor although the open address has the old name', async () => {
    await removeFrom('/studio/videoeditor/alter-name-abc234', editorVideo);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/workplace'));
  });

  it('stays when another video is open', async () => {
    await removeFrom('/studio/videoeditor/anderes-xyz789', editorVideo);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('location')).toHaveTextContent('/studio/videoeditor/anderes-xyz789');
  });
});

describe('RecentItemMenu: renaming a document', () => {
  it('reads the blog anew: its title is the article’s', async () => {
    let renamed = false;
    server.use(
      http.all('http://localhost/api/docs/d1', () => {
        renamed = true;
        return HttpResponse.json({ id: 'd1', title: 'Neu' });
      })
    );
    const { user, queryClient } = renderWithProviders(
      <RecentItemMenu item={item({ kind: 'doc', id: 'd1', href: '/office/d1', subtype: 'docs' })} />
    );
    // A spy: the test client drops unobserved queries at once.
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await user.click(await screen.findByRole('menuitem', { name: 'Umbenennen' }));
    const field = await screen.findByRole('textbox');
    await user.clear(field);
    await user.type(field, 'Neu{Enter}');
    await waitFor(() => expect(renamed).toBe(true));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['sites', 'blog'] }));
  });
});
