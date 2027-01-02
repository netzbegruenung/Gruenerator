import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { calendarGroups, shownEntries } from './calendarChoice';

const entry = (over: Partial<CalendarEntry>): CalendarEntry => ({
  id: 'event:1',
  source: 'event',
  title: 'Termin',
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T19:00:00.000Z',
  path: null,
  calendarId: null,
  editable: false,
  ...over,
});

const input = {
  view: { unavailable: [], connected: [], subscriptions: [] },
  own: [{ id: 'o1', name: 'Vorstand', color: 'red' as const }],
  projects: [
    { id: 'g1', name: 'Ortsverband' },
    { id: 'g2', name: 'Wahlkampf' },
  ],
  hidden: [],
  ticked: [],
};

const rows = (groups: ReturnType<typeof calendarGroups>) =>
  groups.map((g) => [g.label, g.calendars.map((c) => c.name)]);

describe('calendarGroups', () => {
  it('lists kinds, own calendars and projects, which start unticked', () => {
    const groups = calendarGroups(input);
    expect(rows(groups)).toEqual([
      [
        'Meine Kalender',
        ['Aufnahmen', SCHEDULE_POLL_COPY.plural, 'Aufgaben', 'Termine', 'Vorstand'],
      ],
      ['Projekte', ['Ortsverband', 'Wahlkampf']],
    ]);
    expect(groups[0]?.calendars.every((c) => c.isShown)).toBe(true);
    expect(groups[1]?.calendars.some((c) => c.isShown)).toBe(false);
    const [first, second] = groups[1]?.calendars ?? [];
    expect(first?.color).not.toBe(second?.color);
  });

  it('keeps an unreadable calendar in the list and says so', () => {
    const groups = calendarGroups({
      ...input,
      view: {
        unavailable: ['google-calendar', 'subscription', 'card'],
        connected: null,
        subscriptions: [
          { id: 's1', name: 'Ferien', kind: 'link', status: 'unavailable' },
          { id: 's2', name: 'Halb', kind: 'link', status: 'incomplete' },
        ],
      },
    });
    const status = Object.fromEntries(
      groups.flatMap((g) => g.calendars.map((c) => [c.name, c.status]))
    );
    expect(status).toMatchObject({
      Aufgaben: 'nicht lesbar',
      Google: 'nicht lesbar',
      Ferien: 'nicht lesbar',
      Halb: 'unvollständig',
      [SCHEDULE_POLL_COPY.plural]: null,
    });
  });

  it('says it where no subscribed calendar could be named', () => {
    const groups = calendarGroups({
      ...input,
      view: { unavailable: ['subscription'], connected: [], subscriptions: [] },
    });
    expect(groups.find((g) => g.label === 'Abonnierte Kalender')?.note).toMatch(/nicht/);
  });
});

describe('shownEntries', () => {
  const own = entry({ id: 'event:own', calendarId: 'o1' });
  const plain = entry({ id: 'event:plain' });
  const lost = entry({ id: 'sub:1', source: 'subscription', calendarId: 'unknown' });
  const ofProject = entry({ id: 'event:project' });
  const show = (hidden: string[], ticked: string[] = []) => {
    const groups = calendarGroups({ ...input, hidden, ticked });
    return shownEntries({
      entries: [own, plain, lost],
      projects: [{ id: 'g1', entries: [plain, ofProject] }],
      groups,
      hidden,
    });
  };

  it('paints an entry in its calendar and never drops one of an unlisted calendar', () => {
    const shown = show([]);
    expect(shown.map((e) => e.id).sort()).toEqual(['event:own', 'event:plain', 'sub:1']);
    expect(shown.find((e) => e.id === 'event:own')).toMatchObject({
      color: '#c13b32',
      calendarName: 'Vorstand',
    });
    expect(shown.find((e) => e.id === 'event:plain')?.calendarName).toBeNull();
  });

  it('leaves out the unticked, and adds a ticked project without doubling', () => {
    expect(show(['event', 'calendar:o1']).map((e) => e.id)).toEqual(['sub:1']);
    const shown = show([], ['g1']);
    expect(shown.filter((e) => e.id === 'event:plain')).toHaveLength(1);
    expect(shown.find((e) => e.id === 'event:plain')?.calendarName).toBeNull();
    expect(shown.find((e) => e.id === 'event:project')?.calendarName).toBe('Ortsverband');
    // Hidden above, it still belongs to the ticked project.
    expect(show(['event'], ['g1']).find((e) => e.id === 'event:plain')?.calendarName).toBe(
      'Ortsverband'
    );
  });
});
