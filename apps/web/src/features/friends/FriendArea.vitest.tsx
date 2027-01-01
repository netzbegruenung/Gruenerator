import {
  type FriendId,
  type FriendLatestResponse,
  type FriendSettingsResponse,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { berlinDay } from '@gruenerator/shared/utils';
import { toast } from '@gruenerator/ui';
import { within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';

import { FriendArea } from './FriendArea';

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
  latest = {},
}: {
  groala?: Partial<Groala>;
  soli?: Partial<SocialFriendSettingsResponse>;
  latest?: Record<string, FriendLatestResponse>;
} = {}) {
  const stored: Record<string, FriendSettingsResponse> = {
    assistenz: { ...groala, ...g },
    social: { ...soli, ...s },
  };
  const sent: [string, unknown][] = [];
  server.use(
    http.get(API, () => HttpResponse.json({ friends: [summary('social'), summary('assistenz')] })),
    http.get(`${API}/:id/latest`, ({ params }) =>
      HttpResponse.json(latest[String(params.id)] ?? { today: null, latest: null })
    ),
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

const IDS = ['assistenz', 'social'] as const;
function Areas() {
  const [adjusting, setAdjusting] = useState<readonly FriendId[]>([]);
  return IDS.map((id) => (
    <FriendArea
      key={id}
      friendId={id}
      locale="de"
      cardCount={id === 'social' ? 2 : 4}
      adjusting={adjusting.includes(id)}
      onAdjust={(open) =>
        setAdjusting((now) => (open ? [...now, id] : now.filter((other) => other !== id)))
      }
      gesture={null}
    >
      {(roomy) => <p>{`Karten ${id} ${roomy ? 'voll' : 'kurz'}`}</p>}
    </FriendArea>
  ));
}
const show = () => renderWithProviders(<Areas />);
const tile = (name: string) => screen.findByRole('region', { name: `Nachrichten von ${name}` });

/** Die Einstellungen in der Nachrichten-Karte aufklappen. */
async function adjust(user: ReturnType<typeof renderWithProviders>['user'], name: string) {
  const region = within(await tile(name));
  await user.click(region.getByRole('button', { name: `Nachrichten von ${name} anpassen` }));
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

describe('FriendArea', () => {
  it('nennt beide Friends und sagt, was sie tun', async () => {
    serve();
    show();
    for (const [name, role] of [
      [
        'Groala',
        'Stellt dir morgens zusammen, was auf deinen Boards und im Kalender ansteht und was in den Medien läuft.',
      ],
      [
        'Soli',
        'Schaut jeden Tag, was Grüne posten und welche Anlässe anstehen, und schlägt dir passende Posts vor.',
      ],
    ]) {
      const area = within(await screen.findByRole('region', { name }));
      expect(area.getByRole('heading', { level: 2, name })).toBeInTheDocument();
      expect(area.getByText(role)).toBeInTheDocument();
      expect(area.queryByText('Testphase')).toBeNull();
    }
  });

  it('sagt, wann die Nachrichten kommen', async () => {
    serve({ groala: { push: false, weekdays: [1, 3], runHour: 9 } });
    show();
    expect(await screen.findByText('Du bekommst sie Mo, Mi ab 9 Uhr im Chat.')).toBeInTheDocument();
    expect(
      await screen.findByText('Du bekommst sie ab 8 Uhr im Chat, wenn es einen Anlass gibt.')
    ).toBeInTheDocument();
  });

  it('nennt das Handy, wenn Push an ist', async () => {
    serve();
    show();
    expect(
      await screen.findByText('Du bekommst sie Mo–Fr ab 7 Uhr im Chat und aufs Handy.')
    ).toBeInTheDocument();
  });

  it('wirbt ausgeschaltet fürs Einschalten und zeigt keine eigene Karte, aber volle Karten', async () => {
    serve({ groala: { proactive: false }, soli: { proactive: false } });
    show();
    const g = within(await tile('Groala'));
    expect(g.getByText(/^Gerade schreibt dir Groala nur, wenn du fragst\./)).toBeInTheDocument();
    expect(g.getByRole('button', { name: 'Chat öffnen' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tagesbriefing von Groala' })).toBeNull();
    expect(await screen.findByText('Karten assistenz voll')).toBeInTheDocument();
  });

  it('schaltet Groala ein und fragt gleich nach dem Briefing, bei Soli nicht', async () => {
    const sent = serve({ groala: { proactive: false }, soli: { proactive: false } });
    const { user } = show();
    await user.click(await screen.findByRole('switch', { name: 'Nachrichten von Soli' }));
    await waitFor(() => expect(sent).toEqual([['social', { proactive: true }]]));
    await user.click(screen.getByRole('switch', { name: 'Nachrichten von Groala' }));
    await waitFor(() => expect(requestFriendVisitNow).toHaveBeenCalledTimes(1));
    expect(sent[1]).toEqual(['assistenz', { proactive: true }]);
  });

  it('klappt die Einstellungen in der Karte auf und wieder zu', async () => {
    serve();
    const openSettings = vi.fn();
    useSettingsDialogStore.setState({ openSettings });
    const { user } = show();
    const region = await adjust(user, 'Groala');
    for (const name of ['Wann', 'Was drin steht', 'Ton und Zustellung'])
      expect(region.getByRole('heading', { level: 4, name })).toBeInTheDocument();
    await user.click(region.getByRole('button', { name: 'Alle Einstellungen' }));
    expect(openSettings).toHaveBeenCalledWith('friends');
    const done = region.getByRole('button', { name: 'Fertig mit Nachrichten von Groala' });
    expect(done).toHaveTextContent('Fertig');
    expect(done).toHaveAttribute('aria-expanded', 'true');
    await user.click(done);
    expect(region.queryByRole('heading', { level: 4 })).toBeNull();
  });

  it.each([
    ['Groala', 'button', 'Samstag', { weekdays: [1, 2, 3, 4, 5, 6] }],
    ['Groala', 'switch', 'Boards und Projekte', { readBoards: false }],
    ['Groala', 'switch', 'Kalender', { readCalendar: false }],
    ['Groala', 'switch', 'Lage des Tages', { lagebild: false }],
    ['Groala', 'switch', 'Neues von den Grünen', { partyNews: false }],
    ['Groala', 'switch', 'Rückblick und Vorschläge', { recap: false }],
    ['Groala', 'radio', 'Knapp', { tone: 'knapp' }],
    ['Groala', 'switch', 'Push aufs Handy', { push: false }],
    ['Groala', 'switch', 'Auch per Mail', { email: true }],
    ['Soli', 'switch', 'Jahrestage', { anniversaries: false }],
    ['Soli', 'checkbox', 'Facebook', { platforms: ['instagram'] }],
    ['Soli', 'radio', 'Sachlich', { tone: 'sachlich' }],
    ['Soli', 'switch', 'Sharepic mitschicken', { sharepic: false }],
    ['Soli', 'switch', 'Auch per Mail', { email: true }],
  ])('%s: %s „%s“ sendet nur sein Feld', async (name, role, label, patch) => {
    const sent = serve();
    const { user } = show();
    const region = await adjust(user, name);
    await user.click(region.getByRole(role, { name: label }));
    await waitFor(() => expect(sent).toEqual([[name === 'Soli' ? 'social' : 'assistenz', patch]]));
  });

  it.each([
    ['Groala', 'assistenz'],
    ['Soli', 'social'],
  ])('%s: die Uhrzeit ist wählbar', async (name, id) => {
    const sent = serve();
    const { user } = show();
    const region = await adjust(user, name);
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
    const region = await adjust(user, 'Soli');
    await user.type(region.getByRole('textbox', { name: label }), text);
    expect(sent).toEqual([]);
    await user.tab();
    await waitFor(() => expect(sent).toEqual([['social', patch]]));
  });

  it('lässt den letzten Wochentag und die letzte Plattform nicht abwählen', async () => {
    const sent = serve({ groala: { weekdays: [1] }, soli: { platforms: ['instagram'] } });
    const { user } = show();
    const g = await adjust(user, 'Groala');
    await user.click(g.getByRole('button', { name: 'Montag' }));
    const s = await adjust(user, 'Soli');
    await user.click(s.getByRole('checkbox', { name: 'Instagram' }));
    await delay(50);
    expect(sent).toEqual([]);
  });

  it('sperrt ausgeschaltet nur, was ohne Nachricht nichts bewirkt', async () => {
    serve({ groala: { proactive: false }, soli: { proactive: false } });
    const { user } = show();
    const g = await adjust(user, 'Groala');
    expect(g.getByRole('button', { name: 'Montag' })).toBeDisabled();
    expect(g.getByRole('switch', { name: 'Lage des Tages' })).toBeDisabled();
    expect(g.getByRole('radio', { name: 'Knapp' })).toBeEnabled();
    const s = await adjust(user, 'Soli');
    expect(s.getByRole('switch', { name: 'Auch per Mail' })).toBeDisabled();
    expect(s.getByRole('textbox', { name: 'Dein Account' })).toBeEnabled();
  });

  it('sagt, wenn sich ein Friend nach Fehlschlägen abgeschaltet hat', async () => {
    const sent = serve({ soli: { proactive: false, pausedReason: 'failures' } });
    const { user } = show();
    const region = within(await tile('Soli'));
    expect(region.getByText('Pausiert.')).toBeInTheDocument();
    expect(region.getByText('Das Nachsehen ist mehrmals fehlgeschlagen.')).toBeInTheDocument();
    await user.click(region.getByRole('button', { name: 'Nachrichten wieder einschalten' }));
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
    const region = await adjust(user, 'Groala');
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
    const toggle = await screen.findByRole('switch', { name: 'Nachrichten von Groala' });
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
    const toggle = await screen.findByRole('switch', { name: 'Nachrichten von Groala' });
    await user.click(toggle);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Die Einstellung konnte nicht gespeichert werden.')
    );
    expect(toggle).toBeChecked();
  });

  it('bietet bei einem Ausfall je Friend einen neuen Versuch und behält die Karten', async () => {
    serve();
    server.use(http.get(API, () => new HttpResponse(null, { status: 500 }), { once: true }));
    const { user } = show();
    expect(await screen.findByText('Groala ist gerade nicht erreichbar.')).toBeInTheDocument();
    expect(screen.getByText('Soli ist gerade nicht erreichbar.')).toBeInTheDocument();
    expect(screen.getByText('Karten assistenz voll')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Nochmal versuchen' })[0]!);
    await tile('Groala');
    await tile('Soli');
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

  it('zeigt ohne Zugang nur die Karten', async () => {
    serve();
    server.use(http.get(API, () => HttpResponse.json({ friends: [] })));
    show();
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2 })).toBeNull());
    expect(screen.getByText('Karten social voll')).toBeInTheDocument();
  });

  it('ist barrierefrei, zu und offen', async () => {
    serve({ latest: { assistenz: { today: 'posted', latest: BRIEFING }, social: IDEA } });
    const { container, user } = show();
    await screen.findByText('Flyer freigeben');
    await screen.findByText('Schöner Anlass für euch.');
    expect(await axe(container)).toHaveNoViolations();
    await adjust(user, 'Groala');
    await adjust(user, 'Soli');
    expect(await axe(container)).toHaveNoViolations();
  });
});

const TODAY = berlinDay(new Date());
const message = {
  messageId: '11111111-1111-4111-8111-111111111111',
  day: TODAY,
  text: '',
  sources: [],
  sharepic: null,
  briefing: null,
  feedback: null,
};
const BRIEFING: FriendLatestResponse['latest'] = {
  ...message,
  briefing: {
    intro: 'Heute ist eine Aufgabe fällig.',
    sections: [
      {
        title: 'Auf deinen Boards',
        items: [{ title: 'Flyer freigeben', detail: 'heute fällig · Rat', url: '/boards/b1' }],
        more: { label: 'und 4 weitere', url: '/boards' },
        note: null,
      },
      {
        title: 'Termine',
        items: [],
        more: null,
        note: 'Deinen Kalender konnte ich heute nicht lesen.',
      },
    ],
    recap: 'Zuletzt ging es um die Kita.',
    suggestion: 'Hilf mir mit dem Flyer',
  },
};
const IDEA: FriendLatestResponse = {
  today: 'posted',
  latest: {
    ...message,
    text: 'Schöner Anlass für euch.',
    sources: [
      { label: '@gruene auf Instagram', url: 'https://i.example/p/1' },
      { label: 'Termin „Rat“', url: null },
    ],
  },
};

describe('Dein Tag', () => {
  const day = async () =>
    within(await screen.findByRole('region', { name: 'Tagesbriefing von Groala' }));

  it('zeigt die Abschnitte des Briefings mit Links', async () => {
    serve({ latest: { assistenz: { today: 'posted', latest: BRIEFING } } });
    show();
    const card = await day();
    expect(await card.findByText('Flyer freigeben')).toBeInTheDocument();
    // Die Einleitung zählt nur, was darunter steht.
    expect(card.queryByText('Heute ist eine Aufgabe fällig.')).toBeNull();
    expect(card.getByRole('heading', { level: 3, name: /^Dein Tag · \d/ })).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'Flyer freigeben' })).toHaveAttribute(
      'href',
      '/boards/b1'
    );
    expect(card.getByRole('link', { name: 'und 4 weitere' })).toHaveAttribute('href', '/boards');
    expect(card.getByText('Deinen Kalender konnte ich heute nicht lesen.')).toBeInTheDocument();
    expect(card.getByText('Zuletzt ging es um die Kita.')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Hilf mir mit dem Flyer' })).toBeInTheDocument();
  });

  it.each([
    ['silent', 'Heute gibt es nichts Neues für dich.'],
    ['failed', 'Das hat heute noch nicht geklappt. Groala versucht es später noch einmal.'],
    ['pending', 'Groala schreibt gerade dein Briefing.'],
  ] as const)('sagt bei „%s“, woran es liegt, und nie das alte Briefing', async (today, text) => {
    serve({
      groala: { weekdays: [0, 1, 2, 3, 4, 5, 6] },
      latest: { assistenz: { today, latest: { ...BRIEFING!, day: '2026-01-05' } } },
    });
    show();
    const card = await day();
    expect(await card.findByText(text)).toBeInTheDocument();
    expect(card.queryByText('Flyer freigeben')).toBeNull();
    expect(card.getByText('Das Briefing vom 5. Jan. steht noch im Chat.')).toBeInTheDocument();
  });

  it('ist schon ab einem Abschnitt die große Karte, an einem ruhigen Tag nicht', async () => {
    const withSections = (count: number): FriendLatestResponse => ({
      today: 'posted',
      latest: {
        ...BRIEFING!,
        briefing: {
          ...BRIEFING!.briefing!,
          sections: BRIEFING!.briefing!.sections.slice(0, count),
        },
      },
    });
    serve({ latest: { assistenz: withSections(1) } });
    const first = show();
    await (await day()).findByText('Flyer freigeben');
    expect(screen.getByText('Karten assistenz kurz')).toBeInTheDocument();
    first.unmount();

    serve({ latest: { assistenz: withSections(0) } });
    show();
    await (await day()).findByText('Heute ist eine Aufgabe fällig.');
    expect(screen.getByText('Karten assistenz voll')).toBeInTheDocument();
  });

  it('verweist für eine Nachricht ohne Teile in den Chat', async () => {
    serve({ latest: { assistenz: { today: 'posted', latest: message } } });
    show();
    expect(
      await (await day()).findByText('Dein Briefing für heute steht im Chat.')
    ).toBeInTheDocument();
  });
});

describe('Idee für heute', () => {
  const idea = async () =>
    within(await screen.findByRole('region', { name: 'Vorschlag von Soli' }));

  it('zeigt Vorschlag und Quellen und speichert den Daumen', async () => {
    const rated: unknown[] = [];
    serve({ latest: { social: IDEA } });
    server.use(
      http.post(`${API}/feedback`, async ({ request }) => {
        rated.push(await request.json());
        return HttpResponse.json({ ok: true });
      })
    );
    const { user } = show();
    const card = await idea();
    expect(await card.findByText('Schöner Anlass für euch.')).toBeInTheDocument();
    expect(card.getByRole('heading', { level: 3, name: 'Idee für heute' })).toBeInTheDocument();
    expect(card.getByRole('link', { name: '@gruene auf Instagram' })).toHaveAttribute(
      'href',
      'https://i.example/p/1'
    );
    const up = card.getByRole('button', { name: 'Gute Idee' });
    await user.click(up);
    expect(up).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() =>
      expect(rated).toEqual([{ messageId: message.messageId, value: 'positive' }])
    );
  });

  it('nennt eine ältere Idee so und sagt, dass es heute keinen Anlass gibt', async () => {
    serve({
      latest: { social: { today: 'silent', latest: { ...IDEA.latest!, day: '2026-01-09' } } },
    });
    show();
    const card = await idea();
    expect(await card.findByText('Letzte Idee · 9. Jan.')).toBeInTheDocument();
    expect(card.getByText('Heute gibt es keinen neuen Anlass.')).toBeInTheDocument();
  });

  it('erklärt, was kommt, solange es noch keine Idee gab', async () => {
    serve();
    show();
    expect(await (await idea()).findByText('Die erste Idee steht dann hier.')).toBeInTheDocument();
  });
});
