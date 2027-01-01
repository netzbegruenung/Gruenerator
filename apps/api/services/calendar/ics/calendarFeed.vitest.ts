import { beforeEach, describe, expect, it, vi } from 'vitest';

const loadCalendarView = vi.hoisted(() => vi.fn());
const loadProjectCalendarView = vi.hoisted(() => vi.fn());

vi.mock('../calendarView.js', () => ({ loadCalendarView }));
vi.mock('../projectCalendarView.js', () => ({ loadProjectCalendarView }));
vi.mock('../../groups/resolveGroupId.js', () => ({ resolveGroupId: async () => 'g1' }));
vi.mock('../../earlyAccess/earlyAccess.js', () => ({ hasEarlyAccess: async () => true }));
vi.mock('../events/eventAccess.js', () => ({ isActiveMember: async () => true }));
vi.mock('../events/eventRepository.js', () => ({ readEventDetails: async () => new Map() }));
vi.mock('./feedRepository.js', () => ({ getProjectName: async () => 'OV Nord' }));
vi.mock('../../../config/env.js', () => ({ env: {} }));
vi.mock('../../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

const { buildCalendarFile } = await import('./calendarFeed.js');

const EMPTY = { entries: [], unavailable: [], connected: null, subscriptions: [] };

beforeEach(() => {
  loadCalendarView.mockReset().mockResolvedValue(EMPTY);
  loadProjectCalendarView.mockReset().mockResolvedValue(EMPTY);
});

describe('a calendar file', () => {
  it.each([
    ['mine', loadCalendarView],
    ['ov-nord', loadProjectCalendarView],
  ])('loads only the sources asked for (%s)', async (calendar, load) => {
    await buildCalendarFile('u1', calendar, ['event']);
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ sources: ['event'] }));
  });
});
