import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useLocation } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders } from '../../test-utils';

import { type BlogArticleDraft, PublishToBlogDialog } from './PublishToBlogDialog';

const SITES = 'http://localhost/api/sites';
const SITE_A = '11111111-1111-4111-8111-111111111111';
const SITE_B = '22222222-2222-4222-8222-222222222222';
const POST_ID = '33333333-3333-4333-8333-333333333333';

const DRAFT: BlogArticleDraft = {
  title: 'Mehr Radwege',
  excerpt: 'Wir wollen mehr Radwege.',
  body: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Wir wollen mehr Radwege.' }] }],
  },
  droppedImages: 0,
};

const site = (id: string, subdomain: string, role: 'admin' | 'editor' | 'viewer') => ({
  id,
  subdomain,
  site_title: `Website ${subdomain}`,
  role,
});

const listSites = (sites: ReturnType<typeof site>[]) =>
  server.use(http.get(SITES, () => HttpResponse.json({ sites, public_origin: null, limit: 3 })));

function Location() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderDialog(onClose = vi.fn()) {
  const result = renderWithProviders(
    <>
      <PublishToBlogDialog draft={DRAFT} onClose={onClose} />
      <Location />
    </>
  );
  return { ...result, onClose };
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

describe('PublishToBlogDialog', () => {
  it('points to the creator when no Website is writable, hiding viewer roles', async () => {
    listSites([site(SITE_A, 'anna', 'viewer')]);
    renderDialog();
    expect(await screen.findByRole('link', { name: 'Website anlegen' })).toHaveAttribute(
      'href',
      '/sites/erstellen'
    );
    expect(screen.getByRole('button', { name: 'Entwurf anlegen' })).toBeDisabled();
  });

  it('creates the draft on the only Website and opens the article editor', async () => {
    listSites([site(SITE_A, 'anna', 'admin')]);
    let sent: unknown = null;
    server.use(
      http.post(`${SITES}/${SITE_A}/posts`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ post: { id: POST_ID } }, { status: 201 });
      })
    );
    const { user, onClose } = renderDialog();
    const create = await screen.findByRole('button', { name: 'Entwurf anlegen' });
    await waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`/sites/anna/blog/${POST_ID}`)
    );
    expect(onClose).toHaveBeenCalled();
    expect(sent).toEqual({ title: DRAFT.title, excerpt: DRAFT.excerpt, body: DRAFT.body });
  });

  it('asks which Website when there are several, and shows a refusal', async () => {
    listSites([site(SITE_A, 'anna', 'admin'), site(SITE_B, 'bernd', 'editor')]);
    server.use(
      http.post(`${SITES}/${SITE_B}/posts`, () =>
        HttpResponse.json({ error: 'Eine Website hat höchstens 500 Artikel' }, { status: 400 })
      )
    );
    const { user, container } = renderDialog();
    const create = await screen.findByRole('button', { name: 'Entwurf anlegen' });
    await screen.findByRole('group', { name: 'Auf welcher Website?' });
    expect(create).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: /Website bernd/ }));
    await user.click(create);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Eine Website hat höchstens 500 Artikel'
    );
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
    expect(await axe(container)).toHaveNoViolations();
  });
});
