import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { item, sectionsResponse } from '../../../test/marketplaceFixtures';
import { server } from '../../../test/msw-server';

import { CanvaVorlagenRow } from './CanvaVorlagenRow';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders } from '@/test-utils';

const API = 'http://localhost/api/marketplace';

let queries: URLSearchParams[];
let items = [item('template', 'Plakat Canva', { ref: 'tpl-1' })];

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  queries = [];
  items = [item('template', 'Plakat Canva', { ref: 'tpl-1' })];
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'u1' } as never });
  server.use(
    http.get(API, ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return HttpResponse.json(sectionsResponse([{ kind: 'template', items, hasMore: false }]));
    })
  );
});

afterEach(() => {
  useAuthStore.setState({ isAuthenticated: false, user: null });
});

describe('CanvaVorlagenRow', () => {
  it('lists the Canva Vorlagen and links to the Marktplatz', async () => {
    const { container } = renderWithProviders(<CanvaVorlagenRow />);
    const section = await screen.findByRole('region', { name: 'Oder lieber mit Canva?' });

    expect(queries[0]!.get('kinds')).toBe('template');
    expect(queries[0]!.get('templateType')).toBe('canva');
    expect(within(section).getByRole('link', { name: 'Plakat Canva' })).toHaveAttribute(
      'href',
      '/marktplatz?item=template%3Atpl-1'
    );
    expect(within(section).getByRole('link', { name: 'Alle anzeigen' })).toHaveAttribute(
      'href',
      '/marktplatz?kollektion=canva'
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows nothing without Canva Vorlagen', async () => {
    items = [];
    renderWithProviders(<CanvaVorlagenRow />);
    await expect.poll(() => queries.length).toBe(1);
    expect(screen.queryByRole('region', { name: 'Oder lieber mit Canva?' })).toBeNull();
  });
});
