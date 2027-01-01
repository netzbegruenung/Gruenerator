import { describe, expect, it } from 'vitest';

import {
  lingeringCardFind,
  mentionFinds,
  overlapFinds,
  pollFinds,
  selectFinds,
  twoTimesFinds,
  type DealtHints,
  type Find,
  type Mention,
} from './finds.js';

import type { CardHistory, TimedEvent } from './types.js';
import type { SchedulePollListItem } from '@gruenerator/contracts';

// Donnerstag, 7. Jan. 2027; im Januar ist Berlin UTC+1.
const TODAY = '2027-01-07';
const TOMORROW = '2027-01-08';

const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+01:00`).toISOString();
const event = (
  title: string,
  from: string,
  to: string,
  over: Partial<TimedEvent> & { day?: string } = {}
): TimedEvent => ({
  title,
  day: TODAY,
  start: at(over.day ?? TODAY, from),
  end: at(over.day ?? TODAY, to),
  endRead: true,
  sources: ['google-calendar'],
  path: null,
  ...over,
});
const values = (find: Find | null | undefined) => find?.facts.map((f) => f.value).join(' | ') ?? '';
const nothingDealt: DealtHints = { byKey: new Map(), lastCardHintDay: null };
const dealt = (byKey: Record<string, string>, lastCardHintDay: string | null = null) => ({
  byKey: new Map(Object.entries(byKey)),
  lastCardHintDay,
});

describe('overlapFinds', () => {
  const board = event('Kreisvorstand', '18:00', '20:00', { day: TOMORROW });
  const faction = event('Fraktionssitzung', '19:00', '21:00', {
    day: TOMORROW,
    sources: ['event'],
    path: '/termine/x',
  });

  it('nennt beide Termine mit Beginn, Ende und Beleg', () => {
    const [find, ...rest] = overlapFinds([board, faction], TODAY);
    expect(rest).toEqual([]);
    expect(find).toMatchObject({ kind: 'ueberschneidung', day: TOMORROW });
    expect(find!.key).toMatch(/^ueberschneidung:[0-9a-f]{16}$/);
    for (const part of ['Kreisvorstand', 'Fraktionssitzung', 'morgen']) {
      expect(values(find)).toContain(part);
    }
    for (const clock of ['18:00', '20:00', '19:00', '21:00']) {
      expect(values(find)).toContain(clock);
    }
    expect(find!.evidence).toEqual([
      { label: 'Kreisvorstand, morgen 18:00 (Google Kalender)', url: null },
      { label: 'Fraktionssitzung, morgen 19:00', url: '/termine/x' },
    ]);
    expect(find!.notRead).toBeTruthy();
  });

  it('beginnt bei 15 gemeinsamen Minuten', () => {
    const first = event('A', '18:00', '19:00');
    expect(overlapFinds([first, event('B', '18:46', '20:00')], TODAY)).toEqual([]);
    expect(overlapFinds([first, event('B', '18:45', '20:00')], TODAY)).toHaveLength(1);
  });

  it('braucht gelesene Enden, verschiedene Titel und höchstens acht Stunden', () => {
    const first = event('A', '09:00', '12:00');
    expect(overlapFinds([first, event('B', '10:00', '11:00', { endRead: false })], TODAY)).toEqual(
      []
    );
    expect(overlapFinds([first, event('a', '10:00', '11:00')], TODAY)).toEqual([]);
    expect(overlapFinds([first, event('B', '09:00', '17:01')], TODAY)).toEqual([]);
    expect(overlapFinds([first, event('B', '09:00', '17:00')], TODAY)).toHaveLength(1);
    const later = event('B', '10:00', '11:00', { day: TOMORROW });
    expect(overlapFinds([first, later], TODAY)).toEqual([]);
  });

  it('hängt den Schlüssel nicht an die Quellen', () => {
    const both = { ...board, sources: ['google-calendar', 'microsoft-calendar'] };
    expect(overlapFinds([both, faction], TODAY)[0]!.key).toBe(
      overlapFinds([board, faction], TODAY)[0]!.key
    );
  });

  it('meldet ein Paar einmal, auch wenn ein Termin zwei Enden hat', () => {
    const longer = { ...board, end: at(TOMORROW, '20:30'), sources: ['microsoft-calendar'] };
    expect(overlapFinds([board, longer, faction], TODAY)).toHaveLength(1);
  });
});

describe('twoTimesFinds', () => {
  const google = event('Vorstand', '18:00', '19:00');
  const own = event('vorstand ', '18:30', '19:30', { sources: ['event'] });

  it('findet denselben Titel mit abweichendem Beginn in zwei Kalendern', () => {
    const [find] = twoTimesFinds([google, own], TODAY);
    expect(find).toMatchObject({ kind: 'zwei_zeiten', day: TODAY });
    expect(values(find)).toContain('18:00 bis 19:00');
    expect(values(find)).toContain('18:30 bis 19:30');
    expect(find!.evidence).toHaveLength(2);
  });

  it('findet auch ein abweichendes Ende', () => {
    const outlook = event('Vorstand', '18:00', '20:00', { sources: ['microsoft-calendar'] });
    expect(twoTimesFinds([google, outlook], TODAY)).toHaveLength(1);
  });

  it('schweigt innerhalb eines Kalenders, an verschiedenen Tagen und bei angenommenem Ende', () => {
    expect(twoTimesFinds([google, { ...own, sources: ['google-calendar'] }], TODAY)).toEqual([]);
    const tomorrow = event('Vorstand', '18:30', '19:30', { day: TOMORROW, sources: ['event'] });
    expect(twoTimesFinds([google, tomorrow], TODAY)).toEqual([]);
    const poll = event('Vorstand', '18:00', '18:45', { sources: ['poll'], endRead: false });
    expect(twoTimesFinds([google, poll], TODAY)).toEqual([]);
  });

  it('nennt ein angenommenes Ende nie', () => {
    const poll = event('Vorstand', '19:00', '20:00', { sources: ['poll'], endRead: false });
    const [find] = twoTimesFinds([google, poll], TODAY);
    expect(values(find)).not.toContain('20:00');
  });
});

describe('lingeringCardFind', () => {
  const card = (cardId: string, dueDate: string | null) => ({
    boardId: 'b1',
    boardTitle: 'Ratsarbeit',
    cardId,
    title: `Karte ${cardId}`,
    dueDate,
  });
  const history = (entries: Record<string, CardHistory> = {}) => new Map(Object.entries(entries));
  const find = (
    cards: ReturnType<typeof card>[],
    past = history(),
    hints: DealtHints = nothingDealt
  ) => lingeringCardFind(cards, past, hints, TODAY);

  it('meldet eine seit 14 Tagen überfällige Karte mit Link', () => {
    const result = find([card('a b', '2026-12-24')]);
    expect(result).toMatchObject({ kind: 'karte_liegt', day: '2026-12-24' });
    expect(result!.evidence[0]!.url).toBe('/boards/b1?card=a%20b');
    for (const part of ['Karte a b', 'Ratsarbeit', '24.12.', '14 Tagen']) {
      expect(values(result)).toContain(part);
    }
    expect(find([card('a', '2026-12-25')])).toBeNull();
  });

  it('meldet eine Karte beim zehnten Mal im Briefing', () => {
    const shown = (n: number) => history({ 'b1:a': { shown: n, lastAsked: null } });
    expect(find([card('a', null)], shown(9))).not.toBeNull();
    expect(find([card('a', '2026-12-25')], shown(8))).toBeNull();
  });

  it('wählt die am längsten überfällige, sonst die am häufigsten gezeigte', () => {
    expect(values(find([card('a', '2026-12-01'), card('b', '2026-11-01')]))).toContain('Karte b');
    const past = history({
      'b1:a': { shown: 9, lastAsked: null },
      'b1:b': { shown: 12, lastAsked: null },
    });
    expect(values(find([card('a', null), card('b', null)], past))).toContain('Karte b');
  });

  it('wartet 30 Tage nach der alten Frage und nach einem Hinweis', () => {
    const cards = [card('a', '2026-11-01')];
    const asked = (day: string) => history({ 'b1:a': { shown: 20, lastAsked: day } });
    expect(find(cards, asked('2026-12-09'))).toBeNull();
    expect(find(cards, asked('2026-12-08'))).not.toBeNull();

    const { key } = find(cards)!;
    expect(find(cards, history(), dealt({ [key]: '2026-12-09' }))).toBeNull();
    expect(find(cards, history(), dealt({ [key]: '2026-12-07' }))).not.toBeNull();
  });

  it('schreibt höchstens einen Karten-Hinweis in sieben Tagen', () => {
    const cards = [card('a', '2026-11-01')];
    expect(find(cards, history(), dealt({}, '2027-01-01'))).toBeNull();
    expect(find(cards, history(), dealt({}, '2026-12-31'))).not.toBeNull();
  });
});

describe('mentionFinds', () => {
  const mention: Mention = {
    notificationId: 'n1',
    author: 'Alex',
    project: 'Haushalt 2027',
    createdDay: '2027-01-04',
    excerpt: 'Kannst du die Zahlen prüfen?',
    url: '/projekte/p?beitrag=s',
  };

  it('macht aus jeder Erwähnung einen Fund', () => {
    const [find, second] = mentionFinds([mention, { ...mention, notificationId: 'n2' }]);
    expect(find).toMatchObject({ kind: 'erwaehnung', day: '2027-01-04' });
    expect(find!.key).not.toBe(second!.key);
    for (const part of ['Alex', 'Haushalt 2027', '04.01.', 'Zahlen prüfen']) {
      expect(values(find)).toContain(part);
    }
    expect(find!.evidence[0]!.url).toBe('/projekte/p?beitrag=s');
  });

  it('kommt ohne Auszug aus', () => {
    const [find] = mentionFinds([{ ...mention, excerpt: null }]);
    expect(find!.facts.map((f) => f.label)).not.toContain('Auszug');
    expect(find!.notRead).toContain('Wortlaut');
  });
});

describe('pollFinds', () => {
  const poll = (over: Partial<SchedulePollListItem> = {}): SchedulePollListItem => ({
    id: 'u1',
    shareToken: 'tok',
    title: 'Klausur',
    status: 'open',
    closesOn: null,
    isOwner: true,
    ownerName: 'Kim',
    answerCount: 3,
    optionCount: 2,
    createdAt: '2027-01-01T00:00:00.000Z',
    firstDay: '2027-01-20',
    lastDay: '2027-01-21',
    chosen: null,
    ...over,
  });

  it('meldet eine eigene offene Umfrage, deren Frist morgen endet', () => {
    const [find] = pollFinds([poll({ closesOn: TOMORROW })], TODAY);
    expect(find).toMatchObject({ kind: 'umfrage', day: TOMORROW });
    expect(find!.evidence[0]!.url).toBe('/termine/tok');
    for (const part of ['Klausur', 'morgen', '20.01.', '3']) {
      expect(values(find)).toContain(part);
    }
  });

  it('meldet eine Umfrage, deren erster Vorschlag höchstens drei Tage voraus liegt', () => {
    expect(pollFinds([poll({ firstDay: '2027-01-10' })], TODAY)[0]?.day).toBe('2027-01-10');
    expect(pollFinds([poll({ firstDay: TODAY })], TODAY)).toHaveLength(1);
    expect(pollFinds([poll({ firstDay: '2027-01-11' })], TODAY)).toEqual([]);
    expect(pollFinds([poll({ firstDay: '2027-01-06' })], TODAY)).toEqual([]);
  });

  it('schweigt bei fremden, geschlossenen und festgelegten Umfragen', () => {
    const soon = { closesOn: TODAY };
    expect(
      pollFinds(
        [
          poll({ ...soon, isOwner: false }),
          poll({ closesOn: '2027-01-06', status: 'closed' }),
          poll({
            ...soon,
            status: 'decided',
            chosen: { day: TODAY, startTime: null, endTime: null },
          }),
        ],
        TODAY
      )
    ).toEqual([]);
  });
});

describe('selectFinds', () => {
  const find = (key: string, kind: Find['kind'], day: string | null): Find => ({
    kind,
    key,
    day,
    facts: [],
    evidence: [],
    notRead: null,
  });
  const finds = [
    find('u', 'umfrage', TOMORROW),
    find('e', 'erwaehnung', null),
    find('k', 'karte_liegt', '2026-12-01'),
    find('z', 'zwei_zeiten', TODAY),
    find('o', 'ueberschneidung', TODAY),
  ];

  it('legt höchstens drei vor: heute, dann morgen, dann in der Reihenfolge der Arten', () => {
    expect(selectFinds(finds, nothingDealt, TODAY).map((f) => f.key)).toEqual(['o', 'z', 'u']);
  });

  it('lässt Verbuchtes weg, außer bei Karten mit eigener Frist', () => {
    const past = dealt({ o: '2027-01-06', k: '2026-11-01' });
    expect(selectFinds(finds, past, TODAY).map((f) => f.key)).toEqual(['z', 'u', 'k']);
  });
});
