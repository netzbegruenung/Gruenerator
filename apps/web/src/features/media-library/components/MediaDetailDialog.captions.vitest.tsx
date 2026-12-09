import { type MediaItem } from '@gruenerator/shared/media-library';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders } from '../../../test-utils';

import { MediaDetailDialog } from './MediaDetailDialog';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:library-captions');
  URL.revokeObjectURL = vi.fn();
});

const item: MediaItem = {
  id: 'm1',
  shareToken: 'tok',
  mediaType: 'video',
  title: 'Mein Video',
  thumbnailUrl: null,
  fileSize: 1000,
  mimeType: 'video/mp4',
  altText: null,
  uploadSource: 'upload',
  originalFilename: null,
  downloadCount: 0,
  viewCount: 0,
  createdAt: '2026-12-01T10:00:00.000Z',
};

function serveShare(extra: Record<string, unknown>) {
  server.use(
    http.get('*/share/tok', () =>
      HttpResponse.json({
        success: true,
        share: {
          title: 'Mein Video',
          mediaType: 'video',
          sharerName: 'Sam',
          status: 'ready',
          downloadCount: 0,
          ...extra,
        },
      })
    )
  );
}

const renderDialog = () =>
  renderWithProviders(
    <MediaDetailDialog
      item={item}
      onClose={vi.fn()}
      onSave={vi.fn()}
      onDownload={vi.fn()}
      onDelete={vi.fn()}
    />
  );

describe('MediaDetailDialog captions (WCAG 1.2.2)', () => {
  it('offers "Untertitel erzeugen" for an own video without captions', async () => {
    serveShare({ captions: null, isOwner: true });
    renderDialog();

    expect(await screen.findByRole('button', { name: 'Untertitel erzeugen' })).toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('renders the captions track and no button when a transcript exists', async () => {
    serveShare({ captions: [{ startTime: 0, endTime: 2, text: 'Guten Tag' }], isOwner: true });
    renderDialog();

    await vi.waitFor(() =>
      expect(document.querySelector('video track[kind="captions"]')?.getAttribute('src')).toBe(
        'blob:library-captions'
      )
    );
    expect(screen.queryByRole('button', { name: 'Untertitel erzeugen' })).toBeNull();
  });

  it('shows no button when the session does not own the video', async () => {
    serveShare({ captions: null, isOwner: false });
    renderDialog();

    await screen.findByText('Mein Video', { selector: 'h2' });
    await vi.waitFor(() => expect(document.querySelector('video')).not.toBeNull());
    expect(screen.queryByRole('button', { name: 'Untertitel erzeugen' })).toBeNull();
  });
});
