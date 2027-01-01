import {
  type FriendId,
  type FriendSettingsResponse,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';

import { FriendTiles } from './FriendTiles';

import type * as ChatModule from '@gruenerator/chat';
import type * as UiModule from '@gruenerator/ui';

import { useSettingsDialogStore } from '@/features/settings/settingsDialogStore';
import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof UiModule>()),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
const { requestFriendVisitNow } = vi.hoisted(() => ({ requestFriendVisitNow: vi.fn() }));
vi.mock('@gruenerator/chat', async (importOriginal) => ({
  ...(await importOriginal<typeof ChatModule>()),
  requestFriendVisitNow,
}));

type Groala = Extract<FriendSettingsResponse, { friendId: 'assistenz' }>;

const API = 'http://localhost/api/friends';
const shared = {
  proactive: true,
  email: false,
  runHour: null,
  tone: 'locker' as const,
  readBoards: true,
  readCalendar: true,
  cloudFolders: [],
  connectorId: null,
  pausedReason: null,
  sources: { cloudFolders: [], calendarConnected: true, connectors: [] },
};
const groala: Groala = {
  ...shared,
  friendId: 'assistenz',
  push: true,
  weekdays: [1, 2, 3, 4, 5],
  lagebild: true,
  partyNews: true,
  recap: true,
};
const soli: SocialFriendSettingsResponse = {
  ...shared,
  sharepic: true,
  anniversaries: true,
  landesverband: null,
  platforms: ['instagram', 'facebook'],
  postsFor: null,
  account: null,
};

const summary = (id: FriendId) => ({
  id,
  threadId: null,
  slugSuffix: null,
  threadTitle: null,
  unread: false,
  lastMessageAt: null,
  proactive: true,
  pausedReason: null,
});

/** Ein Server, der speichert, was er bekommt; gibt die gesendeten Teilstücke zurück. */
function serve({
  groala: g = {},
  soli: s = {},
}: { groala?: Partial<Groala>; soli?: Partial<SocialFriendSettingsResponse> } = {}) {
  const stored: Record<string, FriendSettingsResponse> = {
    assistenz: { ...groala, ...g },
    social: { ...soli, ...s },
  };
  const sent: [string, unknown][] = [];
  server.use(
    http.get(API, () => HttpResponse.json({ friends: [summary('social'), summary('assistenz')] })),
    http.get(`${API}/:id/settings`, ({ params }) => HttpResponse.json(stored[String(params.id)])),
    http.put(`${API}/:id/settings`, async ({ params, request }) => {
      const id = String(params.id);
      const patch = (await request.json()) as object;
      sent.push([id, patch]);
      stored[id] = { ...stored[id], ...patch } as FriendSettingsResponse;
      return HttpResponse.json(stored[id]);
    })
  );
  return sent;
}

const show = () => renderWithProviders(<FriendTiles gesture={null} onOpenChange={() => {}} />);
const tile = (name: string) => screen.findByRole('region', { name });

/** Kachel aufklappen und darin einen Bereich. */
async function openSection(
  user: ReturnType<typeof renderWithProviders>['user'],
  name: string,
  section: string
) {
  const region = within(await tile(name));
  await user.click(region.getByRole('button', { name: `Mehr Einstellungen für ${name}` }));
  await user.click(region.getByRole('button', { name: new RegExp(`^${section}`) }));
  return region;
}

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});
beforeEach(() => {
  vi.clearAllMocks();
});

describe('FriendTiles', () => {
  it('kennzeichnet beide Friends als Testphase', async () => {
    serve();
    show();
    for (const name of ['Groala', 'Soli']) {
      expect(within(await tile(name)).getByText('Testphase')).toBeInTheDocument();
    }
  });

  it('stellt beide Friends vor, Groala zuerst', async () => {
    serve();
    show();
    await tile('Groala');
    await tile('Soli');
    expect(
      screen.getByText(
        'Groala liest die Nachrichten und behält im Blick, was bei dir ansteht. Morgens bekommst du daraus dein Tagesbriefing.'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Soli kennt die Posts der Grünen und weiß, was gerade läuft. Gibt es einen Anlass zum Posten, bekommst du eine Nachricht.'
      )
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Groala',
      'Soli',
    ]);
  });

  it('schaltet Groala ein und fragt gleich nach dem Briefing, bei Soli nicht', async () => {
    const sent = serve({ groala: { proactive: false }, soli: { proactive: false } });
    const { user } = show();
    await user.click(await screen.findByRole('switch', { name: 'Meldet sich von selbst' }));
    await waitFor(() => expect(sent).toEqual([['social', { proactive: true }]]));
    await user.click(screen.getByRole('switch', { name: 'Tagesbriefing' }));
    await waitFor(() => expect(requestFriendVisitNow).toHaveBeenCalledTimes(1));
    expect(sent[1]).toEqual(['assistenz', { proactive: true }]);
  });

  it('klappt auf, zeigt einen Bereich auf einmal und führt zu allen Einstellungen', async () => {
    serve();
    const openSettings = vi.fn();
    useSettingsDialogStore.setState({ openSettings });
    const onOpenChange = vi.fn();
    const { user } = renderWithProviders(
      <FriendTiles gesture={null} onOpenChange={onOpenChange} />
    );
    const region = within(await tile('Groala'));
    const more = region.getByRole('button', { name: 'Mehr Einstellungen für Groala' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    const when = region.getByRole('button', { name: /^Wann/ });
    const what = region.getByRole('button', { name: /^Was drin steht/ });
    expect(when).toHaveAccessibleName('Wann Mo–Fr, ab 7 Uhr');
    await user.click(when);
    await user.click(what);
    expect(when).toHaveAttribute('aria-expanded', 'false');
    expect(what).toHaveAttribute('aria-expanded', 'true');

    await user.click(region.getByRole('button', { name: 'Alle Einstellungen' }));
    expect(openSettings).toHaveBeenCalledWith('friends');
    await user.click(region.getByRole('button', { name: 'Weniger Einstellungen für Groala' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ['Groala', 'Wann', 'button', 'Samstag', { weekdays: [1, 2, 3, 4, 5, 6] }],
    ['Groala', 'Was drin steht', 'switch', 'Boards und Projekte', { readBoards: false }],
    ['Groala', 'Was drin steht', 'switch', 'Kalender', { readCalendar: false }],
    ['Groala', 'Was drin steht', 'switch', 'Lage des Tages', { lagebild: false }],
    ['Groala', 'Was drin steht', 'switch', 'Neues von den Grünen', { partyNews: false }],
    ['Groala', 'Was drin steht', 'switch', 'Rückblick und Vorschläge', { recap: false }],
    ['Groala', 'Ton und Zustellung', 'radio', 'Knapp', { tone: 'knapp' }],
    ['Groala', 'Ton und Zustellung', 'switch', 'Push aufs Handy', { push: false }],
    ['Groala', 'Ton und Zustellung', 'switch', 'Auch per Mail', { email: true }],
    ['Soli', 'Wann', 'switch', 'Jahrestage', { anniversaries: false }],
    ['Soli', 'Worum es geht', 'checkbox', 'Facebook', { platforms: ['instagram'] }],
    ['Soli', 'Ton und Zustellung', 'radio', 'Sachlich', { tone: 'sachlich' }],
    ['Soli', 'Ton und Zustellung', 'switch', 'Sharepic-Entwurf mitschicken', { sharepic: false }],
    ['Soli', 'Ton und Zustellung', 'switch', 'Auch per Mail', { email: true }],
  ])('%s, %s: %s „%s“ sendet nur sein Feld', async (name, section, role, label, patch) => {
    const sent = serve();
    const { user } = show();
    const region = await openSection(user, name, section);
    await user.click(region.getByRole(role, { name: label }));
    await waitFor(() => expect(sent).toEqual([[name === 'Soli' ? 'social' : 'assistenz', patch]]));
  });

  it.each([
    ['Groala', 'assistenz'],
    ['Soli', 'social'],
  ])('%s: die Uhrzeit ist wählbar', async (name, id) => {
    const sent = serve();
    const { user } = show();
    const region = await openSection(user, name, 'Wann');
    await user.click(region.getByRole('combobox', { name: `Uhrzeit ${name}` }));
    await user.click(await screen.findByRole('option', { name: 'Ab 9 Uhr' }));
    await waitFor(() => expect(sent).toEqual([[id, { runHour: 9 }]]));
  });

  it.each([
    ['Wofür postest du?', { postsFor: 'OV Alfter' }, 'OV Alfter'],
    ['Dein Account', { account: '@gruene_alfter' }, '@gruene_alfter'],
  ])('Soli: „%s“ speichert beim Verlassen', async (label, patch, text) => {
    const sent = serve();
    const { user } = show();
    const region = await openSection(user, 'Soli', 'Worum es geht');
    await user.type(region.getByRole('textbox', { name: label }), text);
    expect(sent).toEqual([]);
    await user.tab();
    await waitFor(() => expect(sent).toEqual([['social', patch]]));
  });

  it('lässt den letzten Wochentag und die letzte Plattform nicht abwählen', async () => {
    const sent = serve({ groala: { weekdays: [1] }, soli: { platforms: ['instagram'] } });
    const { user } = show();
    const g = await openSection(user, 'Groala', 'Wann');
    await user.click(g.getByRole('button', { name: 'Montag' }));
    const s = await openSection(user, 'Soli', 'Worum es geht');
    await user.click(s.getByRole('checkbox', { name: 'Instagram' }));
    await delay(50);
    expect(sent).toEqual([]);
  });

  it('sperrt ausgeschaltet nur, was ohne Nachricht nichts bewirkt', async () => {
    serve({ groala: { proactive: false }, soli: { proactive: false } });
    const { user } = show();
    for (const [name, locked, usable] of [
      ['Groala', ['Wann', 'Was drin steht'], ['Ton und Zustellung']],
      ['Soli', ['Wann'], ['Worum es geht', 'Ton und Zustellung']],
    ] as const) {
      const region = within(await tile(name));
      await user.click(region.getByRole('button', { name: `Mehr Einstellungen für ${name}` }));
      for (const s of locked)
        expect(region.getByRole('button', { name: new RegExp(`^${s}`) })).toBeDisabled();
      for (const s of usable)
        expect(region.getByRole('button', { name: new RegExp(`^${s}`) })).toBeEnabled();
    }
    const s = within(await tile('Soli'));
    await user.click(s.getByRole('button', { name: /^Ton und Zustellung/ }));
    expect(s.getByRole('switch', { name: 'Auch per Mail' })).toBeDisabled();
    expect(s.getByRole('radio', { name: 'Knapp' })).toBeEnabled();
  });

  it('sagt, wenn sich ein Friend nach Fehlschlägen abgeschaltet hat', async () => {
    const sent = serve({ soli: { proactive: false, pausedReason: 'failures' } });
    const { user } = show();
    const region = within(await tile('Soli'));
    expect(region.getByText('Pausiert')).toBeInTheDocument();
    expect(region.getByText('Das Nachsehen ist mehrmals fehlgeschlagen.')).toBeInTheDocument();
    await user.click(region.getByRole('switch', { name: 'Meldet sich von selbst' }));
    await waitFor(() => expect(sent).toEqual([['social', { proactive: true }]]));
  });

  it('sperrt den Kalender, solange keiner verbunden ist', async () => {
    serve({
      groala: {
        readCalendar: false,
        sources: { cloudFolders: [], calendarConnected: false, connectors: [] },
      },
    });
    const { user } = show();
    const region = await openSection(user, 'Groala', 'Was drin steht');
    expect(region.getByRole('switch', { name: 'Kalender' })).toBeDisabled();
    expect(region.getByText('Noch kein Kalender verbunden')).toBeInTheDocument();
  });

  it('endet nach zwei schnellen Klicks beim letzten Wert', async () => {
    serve();
    let calls = 0;
    server.use(
      http.put(`${API}/assistenz/settings`, async ({ request }) => {
        const patch = (await request.json()) as Partial<Groala>;
        calls += 1;
        await delay(60);
        return HttpResponse.json({ ...groala, ...patch });
      })
    );
    const { user } = show();
    const toggle = await screen.findByRole('switch', { name: 'Tagesbriefing' });
    await user.click(toggle);
    await user.click(toggle);
    await waitFor(() => expect(calls).toBe(2));
    await delay(120);
    expect(toggle).toBeChecked();
  });

  it('stellt bei einem Fehler den alten Wert her und sagt es', async () => {
    serve();
    server.use(
      http.put(`${API}/assistenz/settings`, () => new HttpResponse(null, { status: 500 }))
    );
    const { user } = show();
    const toggle = await screen.findByRole('switch', { name: 'Tagesbriefing' });
    await user.click(toggle);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Die Einstellung konnte nicht gespeichert werden.')
    );
    expect(toggle).toBeChecked();
  });

  it('zeigt beim Laden zwei Platzhalter und bei einem Ausfall einen neuen Versuch', async () => {
    server.use(http.get(API, () => new HttpResponse(null, { status: 500 })));
    const { container, user } = show();
    expect(container.querySelectorAll('[aria-busy="true"]')).toHaveLength(2);
    expect(
      await screen.findByText('Groala und Soli sind gerade nicht erreichbar.')
    ).toBeInTheDocument();
    serve();
    await user.click(screen.getByRole('button', { name: 'Nochmal versuchen' }));
    await tile('Groala');
  });

  it('bietet auch dann einen neuen Versuch, wenn nur die Einstellungen ausfallen', async () => {
    serve();
    server.use(
      http.get(`${API}/social/settings`, () => new HttpResponse(null, { status: 500 }), {
        once: true,
      })
    );
    const { user } = show();
    expect(await screen.findByText('Soli ist gerade nicht erreichbar.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nochmal versuchen' }));
    await tile('Soli');
  });

  it('zeigt nichts, wenn der Server keine Friends nennt', async () => {
    server.use(http.get(API, () => HttpResponse.json({ friends: [] })));
    const { container } = show();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('ist barrierefrei, zu und offen', async () => {
    serve();
    const { container, user } = show();
    await tile('Soli');
    await tile('Groala');
    expect(await axe(container)).toHaveNoViolations();
    await openSection(user, 'Groala', 'Ton und Zustellung');
    await openSection(user, 'Soli', 'Worum es geht');
    expect(await axe(container)).toHaveNoViolations();
  });
});
