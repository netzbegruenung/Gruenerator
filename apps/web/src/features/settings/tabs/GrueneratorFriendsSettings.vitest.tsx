/**
 * The friend settings read one response and write partial patches. Empty
 * fields name where their value comes from (project, then roles); only project
 * admins see the form that sets the project's defaults for everyone.
 */
import {
  type FriendSettingsResponse,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { FRIENDS } from '@gruenerator/shared/agents';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { friendStatus } from '@gruenerator/shared/hooks';
import { toast } from '@gruenerator/ui';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { useSettingsDialogStore } from '../settingsDialogStore';

import GrueneratorFriendsSettings from './GrueneratorFriendsSettings';

import type * as ChatModule from '@gruenerator/chat';
import type * as UiModule from '@gruenerator/ui';

import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

const SETTINGS = 'http://localhost/api/friends/social/settings';
const DEFAULTS = 'http://localhost/api/friends/social/project-defaults';
const HENNEF = '11111111-1111-4111-8111-111111111111';
const ALFTER = '22222222-2222-4222-8222-222222222222';

const body = (over: Partial<SocialFriendSettingsResponse> = {}): SocialFriendSettingsResponse => ({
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
  readBoards: false,
  cloudFolders: [],
  readCalendar: false,
  connectorId: null,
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

vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof UiModule>()),
  toast: { success: vi.fn(), error: vi.fn() },
}));

const { requestFriendVisitNow } = vi.hoisted(() => ({ requestFriendVisitNow: vi.fn() }));
vi.mock('@gruenerator/chat', async (importOriginal) => ({
  ...(await importOriginal<typeof ChatModule>()),
  requestFriendVisitNow,
}));

beforeAll(() => {
  // jsdom lacks the pointer-capture API Radix Select calls when opening.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
});

describe('GrueneratorFriendsSettings', () => {
  it('falls back to the roles without a project, and passes axe', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    const { container } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    expect(
      await screen.findByText(/Leer: „Ortsverband Alfter“ aus deinen Rollen/)
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Landesverband' })).toHaveTextContent(
      'Aus deinen Rollen: Bayern'
    );
    expect(screen.queryByRole('form', { name: /Vorgaben für alle/ })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('passes axe in the project-admin state too', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(linked(true))));
    const { container } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await screen.findByRole('form', { name: /Vorgaben für alle/ });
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
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await user.click(await screen.findByRole('combobox', { name: 'Projekt' }));
    await user.click(await screen.findByRole('option', { name: 'Ratsfraktion Hennef' }));

    await waitFor(() => expect(sent).toEqual({ projectId: HENNEF }));
    expect(await screen.findByText(/Leer: „Grüne Hennef“ aus dem Projekt/)).toBeInTheDocument();
    expect(screen.getByText(/Leer: „@gruene_hennef“ aus dem Projekt/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Landesverband' })).toHaveTextContent(
      'Aus dem Projekt: Nordrhein-Westfalen'
    );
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
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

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

  it('hides the own-content rows on an older server', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await screen.findByRole('switch', { name: 'Sharepic-Entwurf mitschicken' });
    expect(screen.queryByRole('switch', { name: 'Boards und Projekt lesen' })).toBeNull();
  });

  it('adds a folder without its label, and says when no calendar is connected', async () => {
    let sent: unknown = null;
    const sources = {
      cloudFolders: [
        { connectionId: 'w1', path: '', label: 'Kampagne' },
        { connectionId: 'od', path: 'Presse', label: 'OneDrive: Presse' },
      ],
      calendarConnected: false,
      connectors: [{ id: HENNEF, name: 'Typeform' }],
    };
    const chosen = [{ connectionId: 'w1', path: '' }];
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body({ sources, cloudFolders: chosen }))),
      http.put(SETTINGS, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(body({ sources }));
      })
    );
    const { user, container } = renderWithProviders(
      <GrueneratorFriendsSettings friends={FRIENDS} />
    );

    expect(await screen.findByText(/Noch kein Kalender verbunden/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Kalender lesen' })).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByText('OneDrive: Presse'));
    await waitFor(() =>
      expect(sent).toEqual({ cloudFolders: [...chosen, { connectionId: 'od', path: 'Presse' }] })
    );
  });

  it('keeps folders picked while an earlier save is still running', async () => {
    const folder = (path: string) => ({ connectionId: 'od', path });
    const sources = {
      cloudFolders: ['A', 'B', 'C'].map((p) => ({ ...folder(p), label: `Ordner ${p}` })),
      calendarConnected: false,
      connectors: [],
    };
    const sent: string[][] = [];
    const answers: Array<() => void> = [];
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body({ sources }))),
      // The answer to a save carries no `sources`, as on the server.
      http.put(SETTINGS, async ({ request }) => {
        const patch = (await request.json()) as Pick<SocialFriendSettingsResponse, 'cloudFolders'>;
        sent.push(patch.cloudFolders.map((f) => f.path));
        await new Promise<void>((resolve) => answers.push(resolve));
        return HttpResponse.json(body(patch));
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await user.click(await screen.findByRole('checkbox', { name: 'Ordner A' }));
    await user.click(screen.getByRole('checkbox', { name: 'Ordner B' }));
    await waitFor(() => expect(answers).toHaveLength(1));
    answers[0]!();
    // The second save starts only now, and the first answer did not undo its click.
    await waitFor(() => expect(answers).toHaveLength(2));
    expect(screen.getByRole('checkbox', { name: 'Ordner B' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Ordner C' }));
    answers[1]!();
    await waitFor(() => expect(answers).toHaveLength(3));
    answers[2]!();

    expect(sent).toEqual([['A'], ['A', 'B'], ['A', 'B', 'C']]);
    for (const name of ['Ordner A', 'Ordner B', 'Ordner C'])
      await waitFor(() => expect(screen.getByRole('checkbox', { name })).toBeChecked());
  });

  it('rolls a failed save back and says so as a toast', async () => {
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body())),
      http.put(SETTINGS, () => HttpResponse.json({ message: 'nope' }, { status: 500 }))
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    const sharepic = await screen.findByRole('switch', { name: 'Sharepic-Entwurf mitschicken' });
    await user.click(sharepic);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Die Einstellung konnte nicht gespeichert werden.')
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => expect(sharepic).not.toBeChecked());
  });

  it('renders one section per friend with its name as heading', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    expect(await screen.findByRole('heading', { name: 'Soli' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /aufklappen|zuklappen/ })).not.toBeInTheDocument();
  });

  it('shows the status as a badge in the section aside', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body({ sharepic: true, runHour: 9 }))));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    const badge = await screen.findByText('Meldet sich ab 9 Uhr · mit Sharepic');
    expect(badge).toHaveAttribute('data-slot', 'badge');
  });

  it('shows the pause reason as section description and keeps the switch reachable', async () => {
    server.use(
      http.get(SETTINGS, () =>
        HttpResponse.json(body({ proactive: false, pausedReason: 'failures' }))
      )
    );
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    expect(
      await screen.findByText(
        'Nach mehreren Fehlschlägen an einem Tag hat er sich selbst abgeschaltet.'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Soli meldet sich von selbst' })).toBeEnabled();
  });

  it('names the Uhrzeit, Projekt and Landesverband comboboxes by their row', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    expect(await screen.findByRole('combobox', { name: 'Uhrzeit' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Projekt' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Landesverband' })).toBeInTheDocument();
  });

  it('changing the hour saves run_hour', async () => {
    let sent: unknown = null;
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body())),
      http.put(SETTINGS, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(body({ runHour: 9 }));
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await user.click(await screen.findByRole('combobox', { name: 'Uhrzeit' }));
    await user.click(await screen.findByRole('option', { name: 'Ab 9 Uhr' }));

    await waitFor(() => expect(sent).toEqual({ runHour: 9 }));
  });

  it('the inherited-value hint is part of the row description', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    const hint = await screen.findByText(/Leer: „Ortsverband Alfter“ aus deinen Rollen/);
    const row = hint.closest('[data-settings-id]');
    expect(row).toHaveAttribute('data-settings-id', 'friends.social.postet_fuer');
    expect(hint).toHaveTextContent('Zum Beispiel');
  });

  it('suggestions are pills that fill the field', async () => {
    let sent: unknown = null;
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body())),
      http.put(SETTINGS, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(body({ postsFor: 'Ortsverband Alfter' }));
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await user.click(await screen.findByRole('radio', { name: 'Ortsverband Alfter' }));

    await waitFor(() => expect(sent).toEqual({ postsFor: 'Ortsverband Alfter' }));
  });

  it('platforms are pills and the last active one cannot be turned off', async () => {
    const sent: unknown[] = [];
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body())),
      http.put(SETTINGS, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(body({ platforms: ['instagram', 'facebook'] }));
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    const instagram = await screen.findByRole('checkbox', { name: 'Instagram' });
    await user.click(instagram);
    expect(sent).toEqual([]);

    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }));
    await waitFor(() => expect(sent).toEqual([{ platforms: ['instagram', 'facebook'] }]));
  });

  it('shows project defaults as a section of their own for project admins', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(linked(true))));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    expect(
      await screen.findByRole('heading', { name: 'Vorgaben für das Projekt „Ratsfraktion Hennef“' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('form', { name: 'Vorgaben für alle in Ratsfraktion Hennef' })
    ).toBeInTheDocument();
  });

  it('shows no defaults section without a linked project', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await screen.findByRole('heading', { name: 'Soli' });
    expect(
      screen.queryByRole('heading', { name: /Vorgaben für das Projekt/ })
    ).not.toBeInTheDocument();
  });

  it('"Für alle speichern" saves both fields at once', async () => {
    let sent: unknown = null;
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(linked(true))),
      http.put(DEFAULTS, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(linked(true));
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    const postsFor = await screen.findByRole('textbox', {
      name: 'Wofür in Ratsfraktion Hennef gepostet wird',
    });
    const account = screen.getByRole('textbox', { name: 'Account von Ratsfraktion Hennef' });
    await user.clear(postsFor);
    await user.type(postsFor, 'Fraktion');
    await user.clear(account);
    await user.type(account, '@fraktion');
    await user.click(screen.getByRole('button', { name: 'Für alle speichern' }));

    await waitFor(() =>
      expect(sent).toEqual({
        projectId: HENNEF,
        postsFor: 'Fraktion',
        account: '@fraktion',
        landesverband: 'NRW',
      })
    );
  });

  it('names the pill groups by their row title', async () => {
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    expect(await screen.findByRole('group', { name: 'Wofür postest du?' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Plattformen' })).toBeInTheDocument();
  });

  it('does not save when the selected suggestion is clicked again', async () => {
    const sent: unknown[] = [];
    server.use(
      http.get(SETTINGS, () => HttpResponse.json(body({ postsFor: 'Ortsverband Alfter' }))),
      http.put(SETTINGS, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(body());
      })
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);

    await user.click(await screen.findByRole('radio', { name: 'Ortsverband Alfter' }));
    expect(sent).toEqual([]);
  });
});

const GROALA = 'http://localhost/api/friends/assistenz/settings';
const GROALA_ONLY = FRIENDS.filter((f) => f.id === 'assistenz');
type GroalaSettings = Extract<FriendSettingsResponse, { friendId: 'assistenz' }>;

const groala = (over: Partial<GroalaSettings> = {}): GroalaSettings => ({
  friendId: 'assistenz',
  proactive: true,
  email: false,
  push: true,
  runHour: null,
  weekdays: [1, 2, 3, 4, 5],
  tone: 'locker',
  readBoards: true,
  cloudFolders: [],
  readCalendar: false,
  connectorId: null,
  lagebild: true,
  partyNews: true,
  recap: true,
  pausedReason: null,
  sources: { cloudFolders: [], calendarConnected: false, connectors: [] },
  ...over,
});

/** Antwortet auf GET und PUT und sammelt, was gespeichert wurde. */
function serveGroala(over: Partial<GroalaSettings> = {}) {
  const sent: unknown[] = [];
  let current = groala(over);
  server.use(
    http.get(GROALA, () => HttpResponse.json(current)),
    http.put(GROALA, async ({ request }) => {
      const patch = (await request.json()) as Partial<GroalaSettings>;
      sent.push(patch);
      current = { ...current, ...patch };
      return HttpResponse.json(current);
    })
  );
  return sent;
}

describe('GrueneratorFriendsSettings: Groala', () => {
  afterEach(() => requestFriendVisitNow.mockClear());

  it('zeigt Groalas Zeilen in der Reihenfolge des Entwurfs', async () => {
    serveGroala();
    const { container } = renderWithProviders(<GrueneratorFriendsSettings friends={GROALA_ONLY} />);

    await screen.findByRole('switch', { name: 'Tagesbriefing' });
    const rows = [...container.querySelectorAll('[data-settings-id]')].map((row) =>
      row.getAttribute('data-settings-id')
    );
    expect(rows).toEqual(
      [
        'tagesbriefing',
        'uhrzeit',
        'wochentage',
        'push',
        'mail',
        'boards',
        'kalender',
        'ordner',
        'lage',
        'parteinews',
        'rueckblick',
        'ton',
        'konnektor',
      ].map((row) => `friends.assistenz.${row}`)
    );
    // Die Wochentage zeigen „Mo“ und heißen „Montag“: so vorgegeben; die
    // (experimentelle) Regel zählt nur ganze Wörter.
    expect(
      await axe(container, { rules: { 'label-content-name-mismatch': { enabled: false } } })
    ).toHaveNoViolations();
  });

  it('fasst Tage und Uhrzeit zusammen', async () => {
    expect(friendStatus(groala())).toBe('Meldet sich Mo–Fr ab 7 Uhr');
    expect(friendStatus(groala({ weekdays: [1, 3], runHour: 9 }))).toBe(
      'Meldet sich Mo, Mi ab 9 Uhr'
    );
    expect(friendStatus(groala({ weekdays: [0, 1, 2, 3, 4, 5, 6] }))).toBe(
      'Meldet sich täglich ab 7 Uhr'
    );
    expect(friendStatus(groala({ weekdays: [6, 0] }))).toBe('Meldet sich Sa, So ab 7 Uhr');
    expect(friendStatus(groala({ proactive: false }))).toBe('Meldet sich nicht von selbst');

    serveGroala();
    renderWithProviders(<GrueneratorFriendsSettings friends={GROALA_ONLY} />);
    expect(await screen.findByText('Meldet sich Mo–Fr ab 7 Uhr')).toHaveAttribute(
      'data-slot',
      'badge'
    );
  });

  it('bietet 5 bis 19 Uhr an, bei Soli weiter 8 bis 19', async () => {
    serveGroala();
    server.use(http.get(SETTINGS, () => HttpResponse.json(body())));
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={FRIENDS} />);
    const hours = () =>
      screen
        .getAllByRole('option')
        .map((o) => o.textContent)
        .filter((label) => !label?.includes('Standard'));
    const range = (first: number) =>
      Array.from({ length: 20 - first }, (_, i) => `Ab ${first + i} Uhr`);

    await user.click(await screen.findByRole('combobox', { name: 'Uhrzeit fürs Briefing' }));
    expect(hours()).toEqual(range(5));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('combobox', { name: 'Uhrzeit' }));
    expect(hours()).toEqual(range(8));
  });

  it('lässt den letzten Wochentag nicht abwählen', async () => {
    const sent = serveGroala({ weekdays: [1] });
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={GROALA_ONLY} />);

    const monday = await screen.findByRole('button', { name: 'Montag' });
    expect(monday).toHaveAttribute('aria-pressed', 'true');
    expect(monday).toHaveTextContent('Mo');
    await user.click(monday);
    expect(sent).toEqual([]);

    const sunday = screen.getByRole('button', { name: 'Sonntag' });
    expect(sunday).toHaveAttribute('aria-pressed', 'false');
    await user.click(sunday);
    await waitFor(() => expect(sent).toEqual([{ weekdays: [0, 1] }]));
  });

  it('sperrt den Kalender ohne Verbindung und verlinkt die Konnektoren', async () => {
    serveGroala();
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={GROALA_ONLY} />);

    expect(await screen.findByRole('switch', { name: 'Kalender im Briefing' })).toBeDisabled();
    expect(screen.getByText(/Noch kein Kalender verbunden/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Konnektoren öffnen' }));
    expect(useSettingsDialogStore.getState().tab).toBe('konnektoren');
  });

  it('fragt nach dem Einschalten sofort nach dem Briefing', async () => {
    const sent = serveGroala({ proactive: false });
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={GROALA_ONLY} />);

    const main = await screen.findByRole('switch', { name: 'Tagesbriefing' });
    expect(screen.getByRole('switch', { name: 'Push aufs Handy' })).toBeDisabled();
    await user.click(main);

    await waitFor(() => expect(requestFriendVisitNow).toHaveBeenCalledTimes(1));
    expect(sent).toEqual([{ proactive: true }]);

    await user.click(main);
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(requestFriendVisitNow).toHaveBeenCalledTimes(1);
  });

  it('fragt nicht nach dem Briefing, wenn das Speichern scheitert', async () => {
    server.use(
      http.get(GROALA, () => HttpResponse.json(groala({ proactive: false }))),
      http.put(GROALA, () => HttpResponse.json({ message: 'nope' }, { status: 500 }))
    );
    const { user } = renderWithProviders(<GrueneratorFriendsSettings friends={GROALA_ONLY} />);

    await user.click(await screen.findByRole('switch', { name: 'Tagesbriefing' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(requestFriendVisitNow).not.toHaveBeenCalled();
  });
});
