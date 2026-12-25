/**
 * Abschnitt „Notebook" für LV-Admins: je Kategorie des LV-Notebooks eine Stufe
 * Hoch/Normal/Niedrig. Gespeichert wird je Kategorie per PUT; scheitert das,
 * steht wieder die alte Stufe da und eine Fehlerzeile darunter.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor } from '../../../test-utils';

import NotebookPrioritiesSection from './NotebookPrioritiesSection';

const URL = 'http://localhost/api/auth/admin/landesverband/berlin/category-priorities';

function list(categories: object[]) {
  return http.get(URL, () => HttpResponse.json({ success: true, data: { categories } }));
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
});

describe('NotebookPrioritiesSection', () => {
  it('lists categories with document count and current level', async () => {
    server.use(
      list([
        { contentType: 'beschluss', documentCount: 412, priority: 'high' },
        { contentType: 'presse', documentCount: 1200, priority: 'normal' },
      ])
    );
    renderWithProviders(<NotebookPrioritiesSection lvId="berlin" />);
    expect(await screen.findByText('Beschlüsse')).toBeInTheDocument();
    expect(screen.getByText('412 Dok.')).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: 'Priorität für Beschlüsse' });
    expect(group.querySelector('[data-state="on"]')?.textContent).toBe('Hoch');
  });

  it('changing a level sends PUT with the contentType', async () => {
    let sent: { contentType?: string; body?: unknown } = {};
    server.use(
      list([{ contentType: 'beschluss', documentCount: 412, priority: 'normal' }]),
      http.put(`${URL}/:contentType`, async ({ params, request }) => {
        sent = { contentType: String(params.contentType), body: await request.json() };
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = renderWithProviders(<NotebookPrioritiesSection lvId="berlin" />);
    await screen.findByText('Beschlüsse');
    await user.click(screen.getByRole('radio', { name: 'Hoch' }));
    await waitFor(() => expect(sent.contentType).toBe('beschluss'));
    expect(sent.body).toEqual({ priority: 'high' });
  });

  it('error response shows an error and restores the previous level', async () => {
    server.use(
      list([{ contentType: 'beschluss', documentCount: 412, priority: 'normal' }]),
      http.put(`${URL}/:contentType`, () =>
        HttpResponse.json({ success: false, error: 'nope' }, { status: 500 })
      )
    );
    const { user } = renderWithProviders(<NotebookPrioritiesSection lvId="berlin" />);
    await screen.findByText('Beschlüsse');
    await user.click(screen.getByRole('radio', { name: 'Hoch' }));
    expect(await screen.findByText('Speichern hat nicht geklappt.')).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: 'Priorität für Beschlüsse' });
    await waitFor(() =>
      expect(group.querySelector('[data-state="on"]')?.textContent).toBe('Normal')
    );
  });

  it('says so when the notebook has no categories', async () => {
    server.use(list([]));
    renderWithProviders(<NotebookPrioritiesSection lvId="berlin" />);
    expect(await screen.findByText(/keine Kategorien/)).toBeInTheDocument();
  });

  it('axe: radiogroup per category has an accessible name', async () => {
    server.use(list([{ contentType: 'beschluss', documentCount: 412, priority: 'low' }]));
    const { container } = renderWithProviders(<NotebookPrioritiesSection lvId="berlin" />);
    await screen.findByText('Beschlüsse');
    expect(await axe(container)).toHaveNoViolations();
  });
});
