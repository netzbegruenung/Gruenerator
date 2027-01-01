/**
 * The Instagram export row reads the ZIP in the browser, posts only the
 * parsed posts and shows what is stored; deleting asks once more.
 */
import { type SocialImportBody, type SocialImportStatus } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { strToU8, zipSync } from 'fflate';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';

import InstagramImportRow from './InstagramImportRow';

import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

const STATUS = 'http://localhost/api/friends/social-import';
const IMPORT = 'http://localhost/api/friends/social-import/instagram';

const empty: SocialImportStatus = {
  platform: 'instagram',
  posts: 0,
  oldest: null,
  newest: null,
  importedAt: null,
};
const stored: SocialImportStatus = {
  platform: 'instagram',
  posts: 2,
  oldest: '2026-03-01T10:00:00.000Z',
  newest: '2026-04-01T10:00:00.000Z',
  importedAt: '2026-12-13T10:00:00.000Z',
};

const POSTS = JSON.stringify([
  { media: [{ uri: 'media/posts/1.jpg', creation_timestamp: 1772359200, title: 'Erster' }] },
  { media: [{ uri: 'media/posts/2.jpg', creation_timestamp: 1775037600, title: 'Zweiter' }] },
]);

function exportZip(): File {
  const zipped = zipSync({
    'your_instagram_activity/media/posts_1.json': strToU8(POSTS),
    'your_instagram_activity/messages/inbox/a_1/message_1.json': strToU8('{"messages":[]}'),
  });
  const file = new File([zipped], 'instagram.zip', { type: 'application/zip' });
  // jsdom's File has no stream(); in browsers Blob.stream() is Baseline since April 2021 (MDN).
  Object.defineProperty(file, 'stream', {
    value: () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(zipped);
          controller.close();
        },
      }),
  });
  return file;
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
});

describe('InstagramImportRow', () => {
  it('explains how to get the export when nothing is stored, and passes axe', async () => {
    server.use(http.get(STATUS, () => HttpResponse.json({ imports: [empty] })));
    const { container } = renderWithProviders(<InstagramImportRow />);
    expect(await screen.findByText('Noch nichts importiert.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Deine Informationen exportieren' })).toHaveAttribute(
      'href',
      'https://accountscenter.instagram.com/info_and_permissions/dyi/'
    );
    expect(screen.queryByRole('button', { name: 'Import löschen' })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sends only the parsed posts and shows the stored state', async () => {
    let sent: SocialImportBody | null = null;
    server.use(
      http.get(STATUS, () => HttpResponse.json({ imports: [empty] })),
      http.post(IMPORT, async ({ request }) => {
        sent = (await request.json()) as SocialImportBody;
        return HttpResponse.json(stored);
      })
    );
    const { user } = renderWithProviders(<InstagramImportRow />);
    await screen.findByText('Noch nichts importiert.');

    await user.upload(screen.getByLabelText('Instagram-Export auswählen'), exportZip());

    expect(await screen.findByText(/^2 Beiträge vom/)).toBeInTheDocument();
    expect(sent!.posts.map((p) => p.caption)).toEqual(['Zweiter', 'Erster']);
    expect(sent!.insights).toEqual([]);
  });

  it('deletes only after the second click', async () => {
    let deleted = false;
    server.use(
      http.get(STATUS, () => HttpResponse.json({ imports: [stored] })),
      http.delete(IMPORT, () => {
        deleted = true;
        return HttpResponse.json(empty);
      })
    );
    const { user } = renderWithProviders(<InstagramImportRow />);

    await user.click(await screen.findByRole('button', { name: 'Import löschen' }));
    expect(deleted).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Wirklich löschen' }));

    await waitFor(() => expect(deleted).toBe(true));
    expect(await screen.findByText('Noch nichts importiert.')).toBeInTheDocument();
  });
});
