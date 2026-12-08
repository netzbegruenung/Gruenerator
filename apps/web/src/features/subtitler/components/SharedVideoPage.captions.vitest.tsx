import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { renderWithProviders } from '../../../test-utils';

import SharedVideoPage from './SharedVideoPage';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:captions-1');
  URL.revokeObjectURL = vi.fn();
});

function serveShare(captions: unknown) {
  server.use(
    http.get('http://localhost/api/subtitler/share/tok', () =>
      HttpResponse.json({
        success: true,
        share: {
          title: 'Reel',
          expiresAt: '2030-01-01T00:00:00.000Z',
          downloadCount: 0,
          sharerName: 'Sam',
          status: 'ready',
          captions,
        },
      })
    )
  );
}

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/share/:shareToken" element={<SharedVideoPage />} />
    </Routes>,
    { route: '/share/tok' }
  );

describe('SharedVideoPage captions (#6269)', () => {
  it('attaches a German captions track built from the shared transcript', async () => {
    serveShare([{ startTime: 0, endTime: 1.5, text: 'Hallo zusammen' }]);
    const { container } = renderPage();

    await screen.findByRole('heading', { name: 'Reel' });
    await waitFor(() =>
      expect(container.querySelector('video track[kind="captions"]')).not.toBeNull()
    );
    const track = container.querySelector('video track[kind="captions"]');
    expect(track?.getAttribute('src')).toBe('blob:captions-1');
    expect(track?.getAttribute('srclang')).toBe('de');
    expect(screen.queryByText(/kein Transkript/)).toBeNull();
  });

  it('renders no empty track and says why when the share has no transcript', async () => {
    serveShare(null);
    const { container } = renderPage();

    await screen.findByRole('heading', { name: 'Reel' });
    expect(container.querySelector('video')).not.toBeNull();
    expect(container.querySelector('track')).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.getByText(/kein Transkript/)).toBeInTheDocument();
  });
});
