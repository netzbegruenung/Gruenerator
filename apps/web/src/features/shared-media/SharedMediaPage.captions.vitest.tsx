import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { renderWithProviders } from '../../test-utils';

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

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/share/:shareToken" element={<SharedMediaPage />} />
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
});
