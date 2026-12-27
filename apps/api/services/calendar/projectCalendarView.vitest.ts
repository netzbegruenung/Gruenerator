import { describe, expect, it, vi } from 'vitest';

const loadProjectTaskBoard = vi.hoisted(() => vi.fn());
const listProjectMeetingsBetween = vi.hoisted(() => vi.fn());
const listProjectDecidedPolls = vi.hoisted(() => vi.fn());
const listEventEntries = vi.hoisted(() => vi.fn(async () => ({ entries: [], complete: true })));

vi.mock('../groups/projectTaskBoard.js', () => ({ loadProjectTaskBoard }));
vi.mock('../meetings/meetingRepository.js', () => ({ listProjectMeetingsBetween }));
vi.mock('../schedulePolls/pollRepository.js', () => ({ listProjectDecidedPolls }));
vi.mock('./events/eventAccess.js', () => ({ isActiveMember: async () => true }));
vi.mock('./events/eventRepository.js', () => ({ listEventEntries }));
vi.mock('./calendarView.js', () => ({
  byStart: () => 0,
  CARDS_TIMEOUT_MS: 1,
  SOURCE_TIMEOUT_MS: 1,
  sourceAttempts: () => ({
    failed: [],
    attempt: (_name: string, _sources: unknown, _ms: number, load: () => unknown) => load(),
  }),
}));
vi.mock('../../utils/logger.js', () => ({ createLogger: () => ({ warn: vi.fn() }) }));

const { loadProjectCalendarView } = await import('./projectCalendarView.js');

describe('loadProjectCalendarView', () => {
  it('loads only the wanted sources', async () => {
    await loadProjectCalendarView({
      userId: 'u1',
      groupId: 'g1',
      from: '2027-01-11',
      to: '2027-01-18',
      sources: ['event'],
    });
    expect(listEventEntries).toHaveBeenCalledOnce();
    expect(listProjectMeetingsBetween).not.toHaveBeenCalled();
    expect(listProjectDecidedPolls).not.toHaveBeenCalled();
    expect(loadProjectTaskBoard).not.toHaveBeenCalled();
  });
});
