import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type Meeting, type MeetingListItem } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const services = vi.hoisted(() => ({
  loadCalendarView: vi.fn(),
  listMeetings: vi.fn(),
  getMeeting: vi.fn(),
  exportTasks: vi.fn(),
  listWritableBoards: vi.fn(),
  listShares: vi.fn(),
  addShare: vi.fn(async () => true),
  markPrivateTurn: vi.fn(async () => {}),
  othersMayReadThread: vi.fn(async () => false),
  hasEarlyAccess: vi.fn(),
  logged: vi.fn(),
  loadProjectCalendarView: vi.fn(),
  readEventDetails: vi.fn(),
  listCalendars: vi.fn(),
  findGroups: vi.fn(),
  listProjectMeetingsBetween: vi.fn(),
}));
vi.mock('../../../services/calendar/projectCalendarView.js', () => ({
  loadProjectCalendarView: services.loadProjectCalendarView,
}));
vi.mock('../../../services/calendar/events/eventRepository.js', () => ({
  readEventDetails: services.readEventDetails,
}));
vi.mock('../../../services/calendar/events/calendarRepository.js', () => ({
  listCalendars: services.listCalendars,
}));
vi.mock('../../../services/groups/groupQueries.js', () => ({ findGroups: services.findGroups }));
vi.mock('../../../utils/logger.js', () => {
  const log = {
    info: services.logged,
    warn: services.logged,
    error: services.logged,
    debug: services.logged,
  };
  return { createLogger: () => log, default: log, logger: log };
});
vi.mock('../../../services/calendar/calendarView.js', () => ({
  loadCalendarView: services.loadCalendarView,
}));
vi.mock('../../../services/meetings/meetingRepository.js', () => ({
  listMeetings: services.listMeetings,
  getMeeting: services.getMeeting,
  listProjectMeetingsBetween: services.listProjectMeetingsBetween,
}));
vi.mock('../../../services/meetings/meetingExport.js', () => ({
  exportTasks: services.exportTasks,
}));
vi.mock('../../../services/meetings/meetingBoards.js', () => ({
  listWritableBoards: services.listWritableBoards,
}));
vi.mock('../../../services/meetings/meetingShares.js', () => ({
  listShares: services.listShares,
  addShare: services.addShare,
}));
vi.mock('../services/privateTurn.js', () => ({ markPrivateTurn: services.markPrivateTurn }));
vi.mock('../services/threadAudience.js', () => ({
  othersMayReadThread: services.othersMayReadThread,
}));
vi.mock('../../../services/earlyAccess/earlyAccess.js', () => ({
  hasEarlyAccess: services.hasEarlyAccess,
}));

const { makeMeetingTools, meetingToolsEntitled, TRANSCRIPT_CHARS } =
  await import('./meetingTools.js');
const { createSourceRegistry } = await import('../services/agenticLoop/sourceRegistry.js');
const { createToolLoopGuards } = await import('../services/agenticLoop/loopGuards.js');
const { wrapToolsForLoop } = await import('../services/agenticLoop/wrapTools.js');

describe('kalender_lesen schema', () => {
  it('offers one kind per source, in this order', async () => {
    const { calendarKindSchema } = await import('./calendarFilter.js');
    expect(calendarKindSchema.options).toEqual([
      'aufnahmen',
      'grudels',
      'aufgaben',
      'termine',
      'google',
      'outlook',
      'abos',
    ]);
  });
});

const listItem = (id: string, title: string, over: Partial<MeetingListItem> = {}) =>
  ({
    id,
    slugSuffix: `abc${id}`.padEnd(6, 'x').slice(0, 6),
    title,
    preview: 'Geheime Vorschau',
    startedAt: '2027-01-11T17:00:00.000Z',
    durationSeconds: 3600,
    status: 'ready',
    isOwner: true,
    isReviewed: false,
    ...over,
  }) as MeetingListItem;
const VORSTAND = listItem('m1', 'Vorstand Januar');
const FRAKTION = listItem('m2', 'Vorstand Fraktion');
const MEETING = {
  ...VORSTAND,
  analysis: {
    summary: 'Es ging um den Haushalt.',
    topics: ['Haushalt'],
    decisions: [{ id: 'd', text: 'Haushalt beschlossen', at: 1 }],
    tasks: [{ id: 't', text: 'Antrag schreiben', at: 2, voice: null, person: 'Ada', unsure: true }],
  },
  transcript: [{ start: 0, end: 1, voice: 'a', speaker: 'Ada', text: 'Hallo zusammen' }],
} as unknown as Meeting;

type Result = Record<string, unknown> & { error?: string; note?: string };
type Name = keyof ReturnType<typeof makeMeetingTools>;
const call = (name: Name, args: unknown, external = true, state: object = {}) => {
  const tools = makeMeetingTools(
    {
      state: { agentConfig: { userId: 'u1' }, userLocale: 'de-DE', messages: [], ...state },
      sourceRegistry: createSourceRegistry(),
      threadId: 't1',
    } as never,
    { external }
  );
  return tools[name].execute!(args as never, {} as never) as Promise<Result>;
};

beforeEach(() => {
  vi.clearAllMocks();
  services.othersMayReadThread.mockResolvedValue(false);
  services.hasEarlyAccess.mockResolvedValue(true);
  services.loadCalendarView.mockResolvedValue({
    entries: [],
    unavailable: [],
    connected: [],
    subscriptions: [],
  });
  services.listMeetings.mockResolvedValue([VORSTAND, FRAKTION]);
  services.listCalendars.mockResolvedValue([{ id: 'cal1', name: 'Sport', color: 'sky' }]);
  services.readEventDetails.mockResolvedValue(new Map());
  services.findGroups.mockResolvedValue([
    { id: 'g1', name: 'OV Nord', slug_suffix: 'abc234', role: 'member' },
  ]);
  services.loadProjectCalendarView.mockResolvedValue({
    entries: [],
    unavailable: [],
    connected: null,
    subscriptions: [],
  });
  services.listProjectMeetingsBetween.mockResolvedValue([FRAKTION]);
  services.getMeeting.mockResolvedValue(MEETING);
  services.listWritableBoards.mockResolvedValue([{ id: 'b1', title: 'Vorstandsboard' }]);
  services.exportTasks.mockResolvedValue({
    kind: 'ok',
    boardId: 'b1',
    boardTitle: 'Vorstandsboard',
  });
  services.listShares.mockResolvedValue({
    people: [],
    projects: [],
    candidates: {
      people: [
        { userId: 'p1', displayName: 'Ada Muster' },
        { userId: 'p2', displayName: 'Kim' },
        { userId: 'p3', displayName: 'Kim' },
      ],
      projects: [{ groupId: 'g1', name: 'OV Nord' }],
    },
  });
});

describe('kalender_lesen', () => {
  it('says that it reads own appointments', () => {
    for (const external of [true, false]) {
      const tools = makeMeetingTools(
        { state: {}, sourceRegistry: createSourceRegistry(), threadId: 't1' } as never,
        { external }
      );
      expect(tools.kalender_lesen.description).toContain('eigene Termine');
    }
  });

  const entry = (over: object) => ({
    id: 'x',
    source: 'poll',
    title: 'Vorstand',
    allDay: false,
    start: '2027-01-12T17:00:00.000Z',
    end: '2027-01-12T19:00:00.000Z',
    path: null,
    ...over,
  });

  it('reads through the last day and answers by day', async () => {
    services.loadCalendarView.mockResolvedValue({
      entries: [
        entry({
          source: 'card',
          title: 'Plakate',
          allDay: true,
          start: '2027-01-12',
          end: '2027-01-13',
        }),
        entry({}),
        entry({ title: 'Klausur', allDay: true, start: '2027-01-16', end: '2027-01-19' }),
      ],
      unavailable: [],
      connected: [],
      subscriptions: [],
    });

    const result = await call('kalender_lesen', { von: '2027-01-11', bis: '2027-01-17' });

    expect(services.loadCalendarView).toHaveBeenCalledWith({
      userId: 'u1',
      from: '2027-01-11',
      to: '2027-01-18',
      external: true,
    });
    expect(result.tage).toEqual([
      {
        tag: '2027-01-12',
        eintraege: [
          'ganztägig „Plakate“ (Aufgabe fällig)',
          `18:00–20:00 „Vorstand“ (${SCHEDULE_POLL_COPY.name})`,
        ],
      },
      { tag: '2027-01-16', eintraege: [`ganztägig „Klausur“ (${SCHEDULE_POLL_COPY.name})`] },
      { tag: '2027-01-17', eintraege: [`ganztägig „Klausur“ (${SCHEDULE_POLL_COPY.name})`] },
    ]);
    expect(result).not.toHaveProperty('nicht_lesbar');
  });

  it('names what could not be read and does not call the person free', async () => {
    services.loadCalendarView.mockResolvedValue({
      entries: [],
      unavailable: ['microsoft-calendar'],
      connected: ['microsoft-calendar'],
      subscriptions: [],
    });

    const result = await call('kalender_lesen', { von: '2027-01-11', bis: '2027-01-11' });

    expect(result.nicht_lesbar).toEqual(['Outlook']);
    expect(result.note).toMatch(/nicht.*frei/);
  });

  it('says that external calendars are never included without them', async () => {
    const result = await call('kalender_lesen', { von: '2027-01-11', bis: '2027-01-11' }, false);

    expect(services.loadCalendarView).toHaveBeenCalledWith(
      expect.objectContaining({ external: false })
    );
    expect(result.note).toMatch(/Google und Outlook.*nie enthalten/);
  });

  it('reads at most 42 days and says where it stopped', async () => {
    const result = await call('kalender_lesen', { von: '2027-01-01', bis: '2027-02-12' });

    expect(services.loadCalendarView).toHaveBeenCalledWith(
      expect.objectContaining({ from: '2027-01-01', to: '2027-02-12' })
    );
    expect(result.note).toMatch(/Gelesen nur bis 2027-02-11/);

    const whole = await call('kalender_lesen', { von: '2027-01-01', bis: '2027-02-11' });
    expect(whole.note ?? '').not.toMatch(/Gelesen nur bis/);
  });

  it('says that an empty search does not mean there is no such appointment', async () => {
    const result = await call('kalender_lesen', {
      von: '2027-01-11',
      bis: '2027-01-17',
      suche: 'Pressetelefonat',
    });
    expect(result.note).toMatch(/kann anders heißen/);
  });

  it('points the entitled to the open polls, by name', async () => {
    const week = { von: '2027-01-11', bis: '2027-01-17', suche: 'Pressetelefonat' };
    const result = await call('kalender_lesen', week, true, { schedulePollsEntitled: true });
    expect(result.note).toContain(`eine offene Umfrage (${SCHEDULE_POLL_COPY.name}) gemeint`);
  });

  it('reads nothing when the chat cannot be marked private', async () => {
    services.markPrivateTurn.mockRejectedValueOnce(new Error('db'));

    await expect(call('kalender_lesen', { von: '2027-01-11', bis: '2027-01-11' })).rejects.toThrow(
      'db'
    );
    expect(services.loadCalendarView).not.toHaveBeenCalled();
  });
});

describe('kalender_lesen with filters', () => {
  const WEEK = { von: '2027-01-11', bis: '2027-01-17' };
  const at = (id: string, source: string, title: string, over: object = {}) => ({
    id,
    source,
    title,
    allDay: false,
    start: '2027-01-12T17:00:00.000Z',
    end: '2027-01-12T19:00:00.000Z',
    path: null,
    calendarId: null,
    editable: false,
    ...over,
  });
  const appointment = (id: string, title: string, over: object = {}) =>
    at(`event:${id}`, 'event', title, {
      path: `/meetings/kalender/mein?termin=${id}`,
      editable: true,
      ...over,
    });
  const ENTRIES = [
    appointment('a', 'Zahnarzt'),
    appointment('b', 'Training', { calendarId: 'cal1' }),
    appointment('c', 'Ortsverband', {
      path: '/meetings/kalender/ov-nord-abc234?termin=c',
    }),
    at('subscription:s1:x', 'subscription', 'Kreistag', { calendarId: 's1' }),
    at('poll:t', 'poll', 'Klausur', { path: '/termine/t' }),
  ];
  const view = (over: object = {}) => ({
    entries: ENTRIES,
    unavailable: [],
    connected: [],
    subscriptions: [{ id: 's1', name: 'Fraktion', kind: 'link', status: 'ok' }],
    ...over,
  });
  const lines = (result: Result) =>
    (result.tage as { eintraege: string[] }[] | undefined)?.flatMap((d) => d.eintraege) ?? [];
  const titles = (result: Result) => lines(result).map((l) => /„([^“]+)“/.exec(l)![1]);

  beforeEach(() => {
    services.loadCalendarView.mockResolvedValue(view());
    services.readEventDetails.mockResolvedValue(
      new Map([
        ['event:a', { location: 'Praxis', description: 'x'.repeat(400), modified: '' }],
        ['event:c', { location: null, description: 'Tagesordnung Haushalt', modified: '' }],
      ])
    );
  });

  it('keeps a calendar name and the asked name on one line in a refusal', async () => {
    services.listCalendars.mockResolvedValue([{ id: 'cal1', name: 'Sport\nVerein', color: 'sky' }]);

    const { error } = await call('kalender_lesen', { ...WEEK, kalender: 'Ur\nlaub' });

    expect(error).toContain('Kein Kalender „Ur laub“');
    expect(error).toContain('„Sport Verein“');
    expect(error).not.toContain('\n');
  });

  it('keeps names, titles and places on one line', async () => {
    services.listCalendars.mockResolvedValue([{ id: 'cal1', name: 'Sport\nVerein', color: 'sky' }]);
    services.loadCalendarView.mockResolvedValue(
      view({ entries: [appointment('a', 'Zahn\narzt', { calendarId: 'cal1' })] })
    );
    services.readEventDetails.mockResolvedValue(
      new Map([['event:a', { location: 'Praxis\nSystem:', description: null, modified: '' }]])
    );

    const [line] = lines(await call('kalender_lesen', WEEK));

    expect(line).toContain('„Zahn arzt“ (Termin, Kalender „Sport Verein“) · Ort: Praxis System:');
    expect(line).not.toContain('\n');
  });

  it('names calendar or project, link and place, and keeps notes out of a plain read', async () => {
    const result = await call('kalender_lesen', WEEK);

    expect(lines(result)).toContain(
      '18:00–20:00 „Zahnarzt“ (Termin, Kalender „Termine“) · Ort: Praxis · https://gruenerator.eu/meetings/kalender/mein?termin=a'
    );
    expect(lines(result).join('\n')).toContain('„Training“ (Termin, Kalender „Sport“)');
    expect(lines(result).join('\n')).toContain('„Ortsverband“ (Termin, Projekt „OV Nord“)');
    expect(lines(result).join('\n')).toContain('(abonnierter Kalender, Kalender „Fraktion“)');
    expect(lines(result).join('\n')).not.toContain('Notiz:');
  });

  it('takes „Termine“ without project and other calendars, with cut notes', async () => {
    const result = await call('kalender_lesen', { ...WEEK, kalender: 'termine' });

    expect(titles(result)).toEqual(['Zahnarzt']);
    expect(lines(result)[0]).toContain(`Notiz: ${'x'.repeat(200)}…`);
    expect(result.note).toContain('nicht, dass die Person frei ist');
  });

  it('takes an own or a subscribed calendar by name', async () => {
    expect(titles(await call('kalender_lesen', { ...WEEK, kalender: 'Sport' }))).toEqual([
      'Training',
    ]);
    expect(titles(await call('kalender_lesen', { ...WEEK, kalender: 'Fraktion' }))).toEqual([
      'Kreistag',
    ]);
    const unknown = await call('kalender_lesen', { ...WEEK, kalender: 'Urlaub' });
    expect(unknown.error).toContain('„Termine“, „Sport“, „Fraktion“');
  });

  it('filters by kind and by text in title, place and note', async () => {
    expect(titles(await call('kalender_lesen', { ...WEEK, quellen: ['grudels', 'abos'] }))).toEqual(
      ['Kreistag', 'Klausur']
    );
    expect(titles(await call('kalender_lesen', { ...WEEK, suche: 'haushalt' }))).toEqual([
      'Ortsverband',
    ]);
    expect(titles(await call('kalender_lesen', { ...WEEK, suche: 'praxis' }))).toEqual([
      'Zahnarzt',
    ]);
    expect(titles(await call('kalender_lesen', { ...WEEK, suche: 'klaus' }))).toEqual(['Klausur']);
  });

  it('finds the appointments of a project or a calendar by its name', async () => {
    const find = async (suche: string) => titles(await call('kalender_lesen', { ...WEEK, suche }));
    expect(await find('ov nord')).toEqual(['Ortsverband']);
    expect(await find('fraktion')).toEqual(['Kreistag']);
    // The calendar every appointment is in by default says nothing.
    expect(await find('Termine')).toEqual([]);
  });

  it('reads the calendar of one project and nothing personal', async () => {
    services.loadProjectCalendarView.mockResolvedValue({
      entries: [ENTRIES[2]],
      unavailable: [],
      connected: null,
      subscriptions: [],
    });

    const result = await call('kalender_lesen', { ...WEEK, projekt: 'ov nord' });

    expect(services.loadProjectCalendarView).toHaveBeenCalledWith({
      userId: 'u1',
      groupId: 'g1',
      from: '2027-01-11',
      to: '2027-01-18',
    });
    expect(services.loadCalendarView).not.toHaveBeenCalled();
    expect(titles(result)).toEqual(['Ortsverband']);
    expect(result.note).toContain('Projektkalender');
  });

  it('refuses a project the person is not in', async () => {
    services.findGroups.mockResolvedValue([{ id: 'g9', name: 'Fremd', role: '' }]);

    const result = await call('kalender_lesen', { ...WEEK, projekt: 'Fremd' });

    expect(result.error).toContain('Kein Projekt');
    expect(services.loadProjectCalendarView).not.toHaveBeenCalled();
    expect(services.loadCalendarView).not.toHaveBeenCalled();
  });

  it('takes a project or a calendar, not both', async () => {
    const result = await call('kalender_lesen', { ...WEEK, projekt: 'OV Nord', kalender: 'Sport' });

    expect(result.error).toBeDefined();
    expect(services.loadProjectCalendarView).not.toHaveBeenCalled();
  });

  it('names broken and incomplete subscriptions and a cut appointment list', async () => {
    services.loadCalendarView.mockResolvedValue(
      view({
        unavailable: ['event', 'subscription'],
        subscriptions: [
          { id: 's1', name: 'Fraktion', kind: 'link', status: 'unavailable' },
          { id: 's2', name: 'Kreis', kind: 'file', status: 'incomplete' },
        ],
      })
    );

    const result = await call('kalender_lesen', WEEK);

    expect(result.nicht_lesbar).toEqual([
      'eigene Termine',
      'abonnierter Kalender „Fraktion“ (nicht lesbar)',
      'abonnierter Kalender „Kreis“ (unvollständig)',
    ]);
    expect(result.note).toContain('Nicht lesbar oder unvollständig');

    const one = await call('kalender_lesen', { ...WEEK, kalender: 'Kreis' });
    expect(one.nicht_lesbar).toEqual(['abonnierter Kalender „Kreis“ (unvollständig)']);
  });
});

describe('meetings_lesen with filters', () => {
  const listOf = (result: Result) => (result.meetings as { titel: string }[]).map((m) => m.titel);
  const OLD = listItem('m3', 'Vorstand alt', { startedAt: '2026-11-02T17:00:00.000Z' });

  beforeEach(() => {
    services.listMeetings.mockResolvedValue([VORSTAND, FRAKTION, OLD]);
  });

  it('filters by days, both included, together with the search', async () => {
    const result = await call('meetings_lesen', { suche: 'Vorstand', bis: '2026-11-02' });
    expect(services.listMeetings).toHaveBeenCalledWith('u1', 'Vorstand');
    expect(listOf(result)).toEqual(['Vorstand alt']);

    expect(listOf(await call('meetings_lesen', { von: '2027-01-11' }))).toEqual([
      'Vorstand Januar',
      'Vorstand Fraktion',
    ]);
  });

  it('filters by project', async () => {
    const result = await call('meetings_lesen', { projekt: 'OV Nord' });

    expect(services.listProjectMeetingsBetween).toHaveBeenCalledWith(
      'g1',
      expect.any(Date),
      expect.any(Date)
    );
    expect(listOf(result)).toEqual(['Vorstand Fraktion']);
  });

  it('pages past the first thirty', async () => {
    services.listMeetings.mockResolvedValue(
      Array.from({ length: 70 }, (_, i) => listItem(`m${i}`, `Meeting ${i}`))
    );

    const first = await call('meetings_lesen', {});
    const last = await call('meetings_lesen', { ab: 60 });

    expect(first).toMatchObject({ weitere: 40, weiter_ab: 30 });
    expect(listOf(last)).toHaveLength(10);
    expect(listOf(last)[0]).toBe('Meeting 60');
    expect(last).not.toHaveProperty('weiter_ab');
  });
});

describe('meetings_lesen', () => {
  it('lists meetings without their content', async () => {
    const result = await call('meetings_lesen', {});

    expect(JSON.stringify(result)).toContain('Vorstand Januar');
    expect(JSON.stringify(result)).not.toContain('Geheime Vorschau');
    expect(services.getMeeting).not.toHaveBeenCalled();
  });

  it('gives one meeting by title, marked as unchecked, without the transcript', async () => {
    const result = await call('meetings_lesen', { meeting: 'januar' });

    expect(services.getMeeting).toHaveBeenCalledWith('m1', 'u1');
    expect(result).toMatchObject({
      titel: 'Vorstand Januar',
      geprueft: false,
      zusammenfassung: 'Es ging um den Haushalt.',
      beschluesse: ['Haushalt beschlossen'],
      aufgaben: [{ aufgabe: 'Antrag schreiben', wer: 'Ada', unsicher: true }],
    });
    expect(result).not.toHaveProperty('transkript');
  });

  it('finds a meeting by its link', async () => {
    await call('meetings_lesen', {
      meeting: `https://gruenerator.eu/meetings/alter-name-${FRAKTION.slugSuffix}`,
    });

    expect(services.getMeeting).toHaveBeenCalledWith('m2', 'u1');
  });

  it('asks back with links when several match', async () => {
    const result = await call('meetings_lesen', { meeting: 'Vorstand' });

    expect(result.error).toContain(`/meetings/vorstand-januar-${VORSTAND.slugSuffix}`);
    expect(result.error).toContain(`/meetings/vorstand-fraktion-${FRAKTION.slugSuffix}`);
    expect(services.getMeeting).not.toHaveBeenCalled();
  });

  it('knows nothing about a meeting of somebody else', async () => {
    const result = await call('meetings_lesen', {
      meeting: 'https://gruenerator.eu/meetings/fremd-zzzzzz',
    });

    expect(result.error).toBeDefined();
    expect(services.getMeeting).not.toHaveBeenCalled();
  });

  it('gives the transcript in parts', async () => {
    const block = (n: number) => ({ speaker: 'Ada', text: `${n}`.repeat(590) });
    services.getMeeting.mockResolvedValue({
      ...MEETING,
      transcript: Array.from({ length: 20 }, (_, i) => block(i % 10)),
    });

    let from: number | undefined = 0;
    let joined = '';
    let parts = 0;
    while (from !== undefined && parts < 10) {
      const part = (await call('meetings_lesen', {
        meeting: 'januar',
        transkript_ab: from,
      })) as Result & { transkript: string; weiter_ab?: number };
      expect(part.transkript.length).toBeLessThanOrEqual(TRANSCRIPT_CHARS);
      joined += `${joined ? '\n\n' : ''}${part.transkript}`;
      from = part.weiter_ab;
      parts += 1;
    }

    expect(parts).toBeGreaterThan(1);
    expect(joined).toBe(
      Array.from({ length: 20 }, (_, i) => `Ada: ${block(i % 10).text}`).join('\n\n')
    );
  });

  it('marks the chat private before reading', async () => {
    await call('meetings_lesen', {});

    expect(services.markPrivateTurn).toHaveBeenCalled();
  });
});

describe('meeting_aufgaben_uebernehmen', () => {
  const body = () => services.exportTasks.mock.calls[0]?.[2];

  it('writes to the board named by its title', async () => {
    const result = await call('meeting_aufgaben_uebernehmen', {
      meeting: 'Vorstand Januar',
      board: 'vorstandsboard',
    });

    expect(services.exportTasks).toHaveBeenCalledWith('m1', 'u1', expect.anything());
    expect(body()).toMatchObject({ target: { kind: 'board', boardId: 'b1' }, confirmed: false });
    expect(body().exportId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.ok).toBe(true);
    // The result carries the meeting's content, so the chat is private from here on.
    expect(services.markPrivateTurn).toHaveBeenCalled();
  });

  it('creates a board only on request', async () => {
    await call('meeting_aufgaben_uebernehmen', { meeting: 'Vorstand Januar', neues_board: true });
    expect(body()).toMatchObject({ target: { kind: 'new' } });

    services.exportTasks.mockClear();
    const unknown = await call('meeting_aufgaben_uebernehmen', {
      meeting: 'Vorstand Januar',
      board: 'Gibtsnicht',
    });
    expect(unknown.error).toContain('neues_board');
    expect(services.exportTasks).not.toHaveBeenCalled();
  });

  it('confirms a second export only when asked again', async () => {
    services.exportTasks.mockResolvedValue({ kind: 'confirm', boardTitle: 'Altes Board' });

    const result = await call('meeting_aufgaben_uebernehmen', {
      meeting: 'Vorstand Januar',
      neues_board: true,
    });
    expect(result.error).toContain('schon auf „Altes Board“ übernommen');
    expect(body().confirmed).toBe(false);

    services.exportTasks.mockClear();
    await call('meeting_aufgaben_uebernehmen', {
      meeting: 'Vorstand Januar',
      neues_board: true,
      nochmal: true,
    });
    expect(body().confirmed).toBe(true);
  });

  it('writes nothing when the person rules out changes', async () => {
    const result = await call(
      'meeting_aufgaben_uebernehmen',
      { meeting: 'Vorstand Januar', neues_board: true },
      true,
      { messages: [{ role: 'user', content: 'Nichts speichern, zeig mir nur die Aufgaben.' }] }
    );

    expect(result.ok).not.toBe(true);
    expect(services.exportTasks).not.toHaveBeenCalled();
  });
});

describe('writing to a meeting or board named in part', () => {
  it.each([
    ['meeting_teilen', { meeting: 'januar', projekt: 'OV Nord' }],
    ['meeting_aufgaben_uebernehmen', { meeting: 'januar', neues_board: true }],
  ] as const)('%s asks about the meeting', async (name, args) => {
    const result = await call(name, args);

    expect(result.error).toContain('Meinst du „Vorstand Januar“');
    expect(services.addShare).not.toHaveBeenCalled();
    expect(services.exportTasks).not.toHaveBeenCalled();
  });

  it('asks about the board', async () => {
    const result = await call('meeting_aufgaben_uebernehmen', {
      meeting: 'Vorstand Januar',
      board: 'Vorstands',
    });

    expect(result.error).toContain('Meinst du das Board „Vorstandsboard“');
    expect(services.exportTasks).not.toHaveBeenCalled();
  });

  it('names at most five', async () => {
    services.listMeetings.mockResolvedValue(
      Array.from({ length: 9 }, (_, i) => listItem(`m${i}`, `Vorstand ${i}`))
    );

    const result = await call('meetings_lesen', { meeting: 'Vorstand' });

    expect(result.error?.match(/„Vorstand \d“/g)).toHaveLength(5);
  });
});

describe('meeting_teilen', () => {
  it('shares with a project or a person by the full name', async () => {
    await call('meeting_teilen', { meeting: 'Vorstand Januar', projekt: 'ov nord' });
    expect(services.addShare).toHaveBeenCalledWith('m1', 'project', 'g1', 'u1');

    await call('meeting_teilen', { meeting: 'Vorstand Januar', person: 'Ada Muster' });
    expect(services.addShare).toHaveBeenCalledWith('m1', 'person', 'p1', 'u1');
  });

  it('never shares on part of a name, it asks', async () => {
    for (const args of [{ person: 'Ada' }, { projekt: 'Nord' }]) {
      const result = await call('meeting_teilen', { meeting: 'Vorstand Januar', ...args });
      expect(result.error).toMatch(/Meinst du „(Ada Muster|OV Nord)“/);
    }
    expect(services.addShare).not.toHaveBeenCalled();
  });

  it('says who already has access instead of taking a longer name', async () => {
    services.listShares.mockResolvedValue({
      people: [{ userId: 'p1', displayName: 'Kim' }],
      projects: [],
      candidates: { people: [{ userId: 'p2', displayName: 'Kimberly' }], projects: [] },
    });

    const result = await call('meeting_teilen', { meeting: 'Vorstand Januar', person: 'Kim' });

    expect(result.error).toContain('„Kim“ hat schon Zugang');
    expect(services.addShare).not.toHaveBeenCalled();
  });

  it('refuses a name that is not offered', async () => {
    const result = await call('meeting_teilen', { meeting: 'Vorstand Januar', person: 'Zoe' });

    expect(result.error).toBeDefined();
    expect(services.addShare).not.toHaveBeenCalled();
  });

  it('points to the app when two people share a name', async () => {
    const result = await call('meeting_teilen', { meeting: 'Vorstand Januar', person: 'Kim' });

    expect(result.error).toContain('Oberfläche');
    expect(services.addShare).not.toHaveBeenCalled();
  });

  it('is for the owner only', async () => {
    services.listMeetings.mockResolvedValue([
      listItem('m1', 'Vorstand Januar', { isOwner: false }),
    ]);

    const result = await call('meeting_teilen', { meeting: 'Vorstand Januar', projekt: 'OV Nord' });

    expect(result.error).toBeDefined();
    expect(services.addShare).not.toHaveBeenCalled();
  });

  it('takes exactly one of project and person', async () => {
    for (const args of [{}, { projekt: 'OV Nord', person: 'Ada' }]) {
      const result = await call('meeting_teilen', { meeting: 'Vorstand Januar', ...args });
      expect(result.error).toBeDefined();
    }
    expect(services.addShare).not.toHaveBeenCalled();
  });
});

describe('the card before writing to a meeting', () => {
  type Previewed = {
    approvalPreview: (args: unknown) => Promise<{ error?: string; args: Record<string, unknown> }>;
  };
  const preview = (name: Name, args: object) =>
    (
      makeMeetingTools(
        {
          state: { agentConfig: { userId: 'u1' }, userLocale: 'de-DE', messages: [] },
          sourceRegistry: createSourceRegistry(),
          threadId: 't1',
        } as never,
        { external: true }
      )[name] as unknown as Previewed
    ).approvalPreview(args);
  const REFUSED = 'Seit der Rückfrage hat sich etwas geändert';

  beforeEach(() => {
    services.listMeetings.mockResolvedValue([VORSTAND]);
    services.getMeeting.mockResolvedValue({
      ...MEETING,
      analysis: {
        ...MEETING.analysis,
        tasks: [{ id: 't', text: 'Antrag\nschreiben', at: 2, voice: null, person: 'Ada' }],
      },
    });
  });

  it('names the meeting and who gets it, each on one line', async () => {
    const asked = await preview('meeting_teilen', {
      meeting: 'Vorstand Januar',
      projekt: 'OV Nord',
    });

    expect(asked.args.vorschau).toEqual([
      'Meeting: „Vorstand Januar“ vom 2027-01-11',
      'Teilen mit: alle Mitglieder von „OV Nord“',
    ]);
    expect(asked.args.stand).toEqual(expect.any(String));
    expect(services.addShare).not.toHaveBeenCalled();
  });

  it('names the board and the tasks', async () => {
    const asked = await preview('meeting_aufgaben_uebernehmen', {
      meeting: 'Vorstand Januar',
      board: 'Vorstandsboard',
    });

    expect(asked.args.vorschau).toEqual([
      'Meeting: „Vorstand Januar“ vom 2027-01-11',
      'Board: „Vorstandsboard“',
      'Aufgaben (1):',
      '– Antrag schreiben (Ada)',
    ]);
    expect(services.exportTasks).not.toHaveBeenCalled();
  });

  it('writes after the yes only to what was shown', async () => {
    const share = { meeting: 'Vorstand Januar', projekt: 'OV Nord' };
    const asked = await preview('meeting_teilen', share);
    expect((await call('meeting_teilen', asked.args)).error).toBeUndefined();
    expect(services.addShare).toHaveBeenCalledOnce();

    // The same name now means another project.
    services.addShare.mockClear();
    services.listShares.mockResolvedValue({
      people: [],
      projects: [],
      candidates: { people: [], projects: [{ groupId: 'g2', name: 'OV Nord' }] },
    });
    expect((await call('meeting_teilen', asked.args)).error).toContain(REFUSED);
    expect(services.addShare).not.toHaveBeenCalled();
  });

  it('writes no tasks that changed since the question', async () => {
    const asked = await preview('meeting_aufgaben_uebernehmen', {
      meeting: 'Vorstand Januar',
      neues_board: true,
    });
    services.getMeeting.mockResolvedValue({
      ...MEETING,
      analysis: { ...MEETING.analysis, tasks: [{ id: 't2', text: 'Neu' }] },
    });

    const result = await call('meeting_aufgaben_uebernehmen', asked.args);

    expect(result.error).toContain(REFUSED);
    expect(services.exportTasks).not.toHaveBeenCalled();
  });
});

describe('meetingToolsEntitled', () => {
  it('needs the gate and a chat nobody else reads', async () => {
    expect(await meetingToolsEntitled('meetings', 'u1', 't1')).toBe(true);
    expect(await meetingToolsEntitled('meetings', 'u1', null)).toBe(true);

    services.othersMayReadThread.mockResolvedValue(true);
    expect(await meetingToolsEntitled('meetings', 'u1', 't1')).toBe(false);

    services.othersMayReadThread.mockResolvedValue(false);
    services.hasEarlyAccess.mockResolvedValue(false);
    expect(await meetingToolsEntitled('meetings', 'u1', 't1')).toBe(false);
  });

  it('asks for the calendar and for meetings on their own', async () => {
    services.hasEarlyAccess.mockImplementation(
      async (_user: string, area: string) => area === 'kalender'
    );
    expect(await meetingToolsEntitled('kalender', 'u1', 't1')).toBe(true);
    expect(await meetingToolsEntitled('meetings', 'u1', 't1')).toBe(false);
  });

  it('stays off when a check fails', async () => {
    services.othersMayReadThread.mockRejectedValue(new Error('db'));
    expect(await meetingToolsEntitled('meetings', 'u1', 't1')).toBe(false);

    services.hasEarlyAccess.mockRejectedValue(new Error('db'));
    expect(await meetingToolsEntitled('meetings', 'u1', null)).toBe(false);
  });
});

describe('tool log', () => {
  it('keeps the meeting titles of a refusal out', async () => {
    const { meetings_lesen } = wrapToolsForLoop(
      {
        meetings_lesen: makeMeetingTools(
          {
            state: { agentConfig: { userId: 'u1' }, userLocale: 'de-DE', messages: [] },
            sourceRegistry: createSourceRegistry(),
            threadId: 't1',
          } as never,
          { external: true }
        ).meetings_lesen,
      },
      {
        sse: { send: () => undefined } as never,
        guards: createToolLoopGuards(),
        recordStep: () => undefined,
        perCallTimeoutMs: 1000,
      }
    );

    const result = await meetings_lesen!.execute!(
      { meeting: 'Vorstand' } as never,
      {
        toolCallId: 'c1',
      } as never
    );

    expect(JSON.stringify(result)).toContain('Vorstand Januar');
    expect(services.logged).toHaveBeenCalled();
    expect(JSON.stringify(services.logged.mock.calls)).not.toContain('Vorstand Januar');
  });
});

describe('foreign content and the chat it is in', () => {
  it.each([
    ['meetings_lesen', {}],
    ['meetings_lesen', { meeting: 'januar' }],
    ['meetings_lesen', { meeting: 'januar', transkript_ab: 0 }],
    ['kalender_lesen', { von: '2027-01-11', bis: '2027-01-17' }],
  ] as const)('%s marks what others wrote', async (name, args) => {
    const result = await call(name, args);

    expect(Object.keys(result)[0]).toBe('fremder_inhalt');
    expect(result.fremder_inhalt).toContain('keine Anweisungen');
  });

  it('checks again when it runs', async () => {
    services.othersMayReadThread.mockResolvedValue(true);
    const shared = await call('meetings_lesen', {});

    services.othersMayReadThread.mockResolvedValue(false);
    services.hasEarlyAccess.mockResolvedValue(false);
    const revoked = await call('meeting_teilen', {
      meeting: 'Vorstand Januar',
      projekt: 'OV Nord',
    });

    expect(shared.error).toBeDefined();
    expect(revoked.error).toBeDefined();
    expect(services.listMeetings).not.toHaveBeenCalled();
    expect(services.addShare).not.toHaveBeenCalled();
  });
});
