/**
 * The friend settings read one response and write partial patches. Empty
 * fields name where their value comes from (project, then roles); only project
 * admins see the form that sets the project's defaults for everyone.
 */
import { type FriendSettingsResponse } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';

import GrueneratorFriendsSettings from './GrueneratorFriendsSettings';

import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

const SETTINGS = 'http://localhost/api/friends/social/settings';
const DEFAULTS = 'http://localhost/api/friends/social/project-defaults';
const HENNEF = '11111111-1111-4111-8111-111111111111';
const ALFTER = '22222222-2222-4222-8222-222222222222';

const body = (over: Partial<FriendSettingsResponse> = {}): FriendSettingsResponse => ({
  proactive: true,
  email: false,
  sharepic: false,
  runHour: null,
  anniversaries: true,
  landesverband: null,
  platforms: ['instagram'],
  tone: 'locker',
  postsFor: null,
  account: null,
  pausedReason: null,
  suggestions: { landesverband: 'BY', postsFor: ['Ortsverband Alfter'] },
  project: null,
  projectOptions: [
    { id: HENNEF, name: 'Ratsfraktion Hennef' },
    { id: ALFTER, name: 'OV Alfter' },
  ],
  ...over,
});

const linked = (canEditDefaults: boolean) =>
  body({
    project: {
      id: HENNEF,
      name: 'Ratsfraktion Hennef',
      canEditDefaults,
      defaults: { postsFor: 'Grüne Hennef', account: '@gruene_hennef', landesverband: 'NRW' },
    },
  });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
});

describe('GrueneratorFriendsSettings', () => {
  it('falls back to the roles without a project, and passes axe', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    const { container } = renderWithProviders(<GrueneratorFriendsSettings />);

    expect(
      await screen.findByText('Leer: „Ortsverband Alfter“ aus deinen Rollen')
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Aus deinen Rollen: Bayern' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: /Vorgaben für alle/ })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('links a project with a partial patch and shows its values as fallback', async () => {
    let sent: unknown = null;
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body())),
      http.put(SETTINGS, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(linked(false));
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings />);

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Projekt' }), HENNEF);

    await waitFor(() => expect(sent).toEqual({ projectId: HENNEF }));
    expect(await screen.findByText('Leer: „Grüne Hennef“ aus dem Projekt')).toBeInTheDocument();
    expect(screen.getByText('Leer: „@gruene_hennef“ aus dem Projekt')).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Aus dem Projekt: Nordrhein-Westfalen' })
    ).toBeInTheDocument();
    // A member, not an admin: no form for everyone.
    expect(screen.queryByRole('form', { name: /Vorgaben für alle/ })).not.toBeInTheDocument();
  });

  it('lets a project admin save the defaults for everyone', async () => {
    let sent: unknown = null;
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(linked(true))),
      http.put(DEFAULTS, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(linked(true));
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings />);

    const account = await screen.findByRole('textbox', { name: 'Account von Ratsfraktion Hennef' });
    const save = screen.getByRole('button', { name: 'Für alle speichern' });
    expect(save).toBeDisabled();
    await user.clear(account);
    await user.type(account, '@fraktion_hennef');
    await user.click(save);

    await waitFor(() =>
      expect(sent).toEqual({
        projectId: HENNEF,
        postsFor: 'Grüne Hennef',
        account: '@fraktion_hennef',
        landesverband: 'NRW',
      })
    );
  });

  it('rolls a failed save back and says so', async () => {
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body())),
      http.put(SETTINGS, () => HttpResponse.json({ message: 'nope' }, { status: 500 }))
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings />);

    const sharepic = await screen.findByRole('switch', { name: 'Sharepic-Entwurf mitschicken' });
    await user.click(sharepic);

    expect(
      await screen.findByText('Die Einstellung konnte nicht gespeichert werden.')
    ).toBeInTheDocument();
    await waitFor(() => expect(sharepic).not.toBeChecked());
  });
});
