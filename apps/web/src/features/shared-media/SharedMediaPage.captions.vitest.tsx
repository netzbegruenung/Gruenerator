import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders } from '../../test-utils';

import SharedMediaPage from './SharedMediaPage';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:captions-2');
  URL.revokeObjectURL = vi.fn();
});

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

function SubtitleFlow() {
  const state = useLocation().state as { videoStartFiles?: File[] } | null;
  return <p>Simple Reel: {state?.videoStartFiles?.map((f) => f.name).join(',')}</p>;
}

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/share/:shareToken" element={<SharedMediaPage />} />
      <Route path="/studio/video" element={<SubtitleFlow />} />
    </Routes>,
    { route: '/share/tok' }
  );

describe('SharedMediaPage captions (#6269)', () => {
  it('attaches a captions track when the share carries a transcript', async () => {
    serveShare({ captions: [{ startTime: 0, endTime: 2, text: 'Guten Tag' }] });
    const { container } = renderPage();

    await screen.findByRole('heading', { name: /Mein Video/ });
    await waitFor(() =>
      expect(container.querySelector('video track[kind="captions"]')?.getAttribute('src')).toBe(
        'blob:captions-2'
      )
    );
  });

  it('renders no track and a hint for a video without a transcript', async () => {
    serveShare({ captions: null });
    const { container } = renderPage();

    await screen.findByRole('heading', { name: /Mein Video/ });
    expect(container.querySelector('video')).not.toBeNull();
    expect(container.querySelector('track')).toBeNull();
    expect(screen.getByText(/kein Transkript/)).toBeInTheDocument();
  });

  it('offers "Untertitel erzeugen" to the owner of a video without captions', async () => {
    serveShare({ captions: null, isOwner: true });
    const { container } = renderPage();

    expect(await screen.findByRole('button', { name: 'Untertitel erzeugen' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows no button to a viewer who does not own the video', async () => {
    serveShare({ captions: null, isOwner: false });
    renderPage();

    await screen.findByText(/kein Transkript/);
    expect(screen.queryByRole('button', { name: 'Untertitel erzeugen' })).toBeNull();
  });

  it('shows no button when the video already has captions', async () => {
    serveShare({ captions: [{ startTime: 0, endTime: 2, text: 'Guten Tag' }], isOwner: true });
    renderPage();

    await screen.findByRole('heading', { name: /Mein Video/ });
    expect(screen.queryByRole('button', { name: 'Untertitel erzeugen' })).toBeNull();
  });

  it('hands the video to the subtitle flow on click', async () => {
    serveShare({ captions: null, isOwner: true });
    server.use(
      http.get('*/share/tok/download', () =>
        HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer)
      )
    );
    const { user } = renderPage();

    await user.click(await screen.findByRole('button', { name: 'Untertitel erzeugen' }));
    expect(await screen.findByText('Simple Reel: Mein_Video.mp4')).toBeInTheDocument();
  });
});
