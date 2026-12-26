import { beforeEach, describe, expect, it, vi } from 'vitest';

import { env } from '../../config/env.js';

import type { McpServer } from '@modelcontextprotocol/server';

const mocks = vi.hoisted(() => ({
  listMeetings: vi.fn(async (): Promise<unknown[]> => []),
  listMeetingsBetween: vi.fn(async (): Promise<unknown[]> => []),
  listDecidedPolls: vi.fn(async (): Promise<unknown[]> => []),
  listMyOpenCards: vi.fn(async (): Promise<unknown[]> => []),
  getMeeting: vi.fn(),
  exportTasks: vi.fn(),
  listShares: vi.fn(),
  addShare: vi.fn(),
  getNango: vi.fn(),
}));
// Only Nango and the own sources are mocked: `loadCalendarView` is the real one.
vi.mock('../../config/nango.js', async (original) => ({
  ...(await original<typeof import('../../config/nango.js')>()),
  getNango: mocks.getNango,
}));
// Which providers are admin-only is asked in the database.
vi.mock('../../utils/adminAuthz.js', async (original) => ({
  ...(await original<typeof import('../../utils/adminAuthz.js')>()),
  isInstanceAdmin: vi.fn(async () => true),
}));
vi.mock('../../services/connections/calendar.js', () => ({
  readCalendar: vi.fn(async () => ({
    events: [
      {
        id: 'g1',
        title: 'Zahnarzt privat',
        allDay: false,
        start: '2027-01-12T09:00:00.000Z',
        end: '2027-01-12T10:00:00.000Z',
      },
    ],
    free: [],
  })),
}));
vi.mock('../../services/meetings/meetingRepository.js', () => ({
  ASSUMED_DURATION_SECONDS: 3600,
  listMeetings: mocks.listMeetings,
  listMeetingsBetween: mocks.listMeetingsBetween,
  getMeeting: mocks.getMeeting,
}));
vi.mock('../../services/meetings/meetingExport.js', () => ({ exportTasks: mocks.exportTasks }));
vi.mock('../../services/meetings/meetingShares.js', () => ({
  listShares: mocks.listShares,
  addShare: mocks.addShare,
}));
vi.mock('../../services/schedulePolls/pollRepository.js', () => ({
  listDecidedPolls: mocks.listDecidedPolls,
}));
vi.mock('../../services/schedulePolls/pollService.js', () => ({
  pollPath: (token: string) => `/termine/${token}`,
}));
vi.mock('../../services/boards/myOpenCards.js', () => ({
  listMyOpenCards: mocks.listMyOpenCards,
}));

const { registerMeetingTools } = await import('./meetingTools.js');
const { makeMeetingTools } = await import('../chat/agents/meetingTools.js');
const { makeMcpPersonalCtx } = await import('./chatToolBridge.js');

type Handler = (args: Record<string, unknown>) => Promise<{ content: { text: string }[] }>;
type Config = { description: string; annotations: { destructiveHint: boolean } };
const tools = new Map<string, { config: Config; run: Handler }>();
const RANGE = { von: '2027-01-11', bis: '2027-01-17' };

beforeEach(() => {
  vi.clearAllMocks();
  tools.clear();
  env.NANGO_SECRET_KEY = 'nango-secret-for-the-test';
  mocks.getNango.mockReturnValue({
    listConnections: async () => ({
      connections: [{ provider_config_key: 'google-calendar', connection_id: 'c1' }],
    }),
    getConnection: async () => ({ credentials: { access_token: 'token' } }),
  });
  mocks.listMeetings.mockResolvedValue([
    { id: 'm1', slugSuffix: 'abc123', title: 'Vorstand Januar', isOwner: true, startedAt: START },
  ]);
  mocks.listShares.mockResolvedValue({
    people: [],
    projects: [],
    candidates: { people: [], projects: [{ groupId: 'g1', name: 'OV Nord' }] },
  });
  register(true);
});

const START = '2027-01-11T17:00:00.000Z';

function register(read: boolean) {
  registerMeetingTools(
    {
      registerTool: (name: string, config: Config, run: Handler) =>
        tools.set(name, { config, run }),
    } as unknown as McpServer,
    { userId: 'u1', userLocale: 'de-DE', read, write: true, share: true }
  );
}

describe('kalender_lesen over MCP', () => {
  it('never asks Nango, even with Google connected', async () => {
    const { config, run } = tools.get('kalender_lesen')!;

    const answer = (await run(RANGE)).content[0]!.text;

    expect(mocks.listMeetingsBetween).toHaveBeenCalled();
    expect(mocks.getNango).not.toHaveBeenCalled();
    expect(answer).not.toContain('Zahnarzt privat');
    expect(answer).toContain('nie enthalten');
    expect(config.description).toContain(
      'Termine aus Google und Outlook sind nicht enthalten; schließe aus einer Lücke nicht, dass die Person frei ist.'
    );
  });

  // Gegenprobe: dieselben Mocks liefern den Termin, sobald extern gelesen wird.
  it('would show the Google event in the chat', async () => {
    const chat = makeMeetingTools(makeMcpPersonalCtx('u1', 'de-DE'), { external: true });

    const answer = await chat.kalender_lesen.execute!(RANGE as never, {} as never);

    expect(JSON.stringify(answer)).toContain('Zahnarzt privat');
  });
});

describe('writing over MCP', () => {
  it.each([
    ['meeting_aufgaben_uebernehmen', { meeting: 'Vorstand Januar', neues_board: true }],
    ['meeting_teilen', { meeting: 'Vorstand Januar', projekt: 'ov nord' }],
  ])('%s does nothing without confirm=true', async (name, args) => {
    const { config, run } = tools.get(name)!;
    expect(config.description).toContain('confirm=true');
    expect(config.description).not.toContain('Die Oberfläche fragt');

    const asked = (await run({ ...args, confirm: false })).content[0]!.text;

    expect(asked).toContain('confirm=true');
    expect(asked).toContain('„Vorstand Januar“');
    expect(mocks.exportTasks).not.toHaveBeenCalled();
    expect(mocks.addShare).not.toHaveBeenCalled();
  });

  it('names the resolved project in the question', async () => {
    const { run } = tools.get('meeting_teilen')!;

    const asked = await run({ meeting: 'Vorstand Januar', projekt: 'ov nord' });

    expect(asked.content[0]!.text).toContain('„OV Nord“');
  });

  it('asks about a part of a name instead of offering to confirm it', async () => {
    const { run } = tools.get('meeting_teilen')!;

    const asked = (await run({ meeting: 'Vorstand Januar', projekt: 'Nord' })).content[0]!.text;

    expect(asked).toContain('Meinst du „OV Nord“');
    expect(asked).not.toContain('confirm=true');
  });

  it('keeps meeting titles from a token that may not read', async () => {
    tools.clear();
    register(false);
    expect(tools.has('meetings_lesen')).toBe(false);
    const { run } = tools.get('meeting_teilen')!;

    for (const args of [
      { meeting: 'januar', projekt: 'OV Nord' },
      { meeting: 'Vorstand Januar', projekt: 'OV Nord' },
    ]) {
      const asked = (await run(args)).content[0]!.text.replaceAll(args.meeting, '');
      expect(asked).not.toMatch(/januar/i);
    }
    mocks.addShare.mockResolvedValue(true);
    const done = await run({ meeting: 'Vorstand Januar', projekt: 'OV Nord', confirm: true });
    expect(mocks.addShare).toHaveBeenCalled();
    expect(done.content[0]!.text).not.toMatch(/januar/i);
  });

  it('marks only sharing as destructive', () => {
    expect(tools.get('meeting_aufgaben_uebernehmen')!.config.annotations.destructiveHint).toBe(
      false
    );
    expect(tools.get('meeting_teilen')!.config.annotations.destructiveHint).toBe(true);
  });
});
