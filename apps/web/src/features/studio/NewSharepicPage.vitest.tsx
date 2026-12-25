import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { server } from '../../test/msw-server';
import { openTabFromState } from '../image-studio/openTabState';

import NewSharepicPage from './NewSharepicPage';

vi.mock('@gruenerator/canvas-editor/skeleton', () => ({
  CanvasEditorSkeleton: () => <div>lädt</div>,
}));
vi.mock('../image-studio/canvasQuery', () => ({ seedCanvasQuery: vi.fn() }));

const API = 'http://localhost/api';

const canvasDocument = {
  id: 'canvas-7',
  title: 'Neues Sharepic',
  created_by: 'u1',
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z',
  permissions: null,
  is_public: false,
  template_type: 'freeform',
  base_template_id: null,
  thumbnail_url: null,
  page_count: 1,
  initial_state: {},
  format: 'post-portrait',
};

function Editor() {
  const location = useLocation();
  return (
    <p>
      {location.pathname} · Tab {openTabFromState(location.state) ?? 'keiner'}
    </p>
  );
}

function renderPage(search = '') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/studio/sharepic/neu${search}`]}>
        <Routes>
          <Route path="/studio/sharepic/neu" element={<NewSharepicPage />} />
          <Route path="/studio/canvas/:id" element={<Editor />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: API, authMode: 'cookie' }));
});

let bodies: Record<string, unknown>[];
beforeEach(() => {
  bodies = [];
  server.use(
    http.post(`${API}/canvas`, async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json(canvasDocument, { status: 201 });
    })
  );
});

describe('NewSharepicPage', () => {
  it('creates one blank page and opens the editor on the Vorlagen tab', async () => {
    useAuthStore.setState({ locale: 'de-DE' });
    renderPage();
    expect(await screen.findByText('/studio/canvas/canvas-7 · Tab vorlagen')).toBeInTheDocument();
    expect(bodies).toEqual([
      {
        title: 'Neues Sharepic',
        template_type: 'freeform',
        format: 'post-portrait',
        page_count: 1,
      },
    ]);
  });

  it('starts Austrian users on the Austrian blank page', async () => {
    useAuthStore.setState({ locale: 'de-AT' });
    renderPage();
    await screen.findByText(/Tab vorlagen/);
    expect(bodies[0]).toMatchObject({ template_type: 'freeform-at' });
  });

  it('says so when the canvas cannot be created', async () => {
    server.use(
      http.post(`${API}/canvas`, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 }))
    );
    renderPage();
    expect(await screen.findByText('Design nicht angelegt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zurück zum Workplace' })).toBeInTheDocument();
  });

  it('opens a story in 9:16 on the Vorlagen tab', async () => {
    useAuthStore.setState({ locale: 'de-DE' });
    renderPage('?format=story-portrait');
    await screen.findByText(/Tab vorlagen/);
    expect(bodies[0]).toMatchObject({ title: 'Neue Story', format: 'story-portrait' });
  });

  it('opens a wide format with its starter design, without the Vorlagen tab', async () => {
    useAuthStore.setState({ locale: 'de-DE' });
    renderPage('?format=newsletter-header');
    expect(await screen.findByText('/studio/canvas/canvas-7 · Tab keiner')).toBeInTheDocument();
    expect(bodies[0]).toMatchObject({ title: 'Newsletter-Header', format: 'newsletter-header' });
    const state = (bodies[0] as { initial_state: { pages: Array<{ state: unknown }> } })
      .initial_state;
    expect(state.pages).toHaveLength(1);
    expect(state.pages[0]!.state).toMatchObject({
      additionalTexts: [{ id: 'bn-dachzeile' }, { id: 'bn-headline' }, { id: 'bn-subline' }],
    });
  });

  it.each(['print-a4-hoch', 'quatsch'])('refuses %s and creates nothing', async (format) => {
    renderPage(`?format=${format}`);
    expect(
      await screen.findByText('Dieses Format gibt es im Workplace nicht.')
    ).toBeInTheDocument();
    expect(bodies).toEqual([]);
  });
});
