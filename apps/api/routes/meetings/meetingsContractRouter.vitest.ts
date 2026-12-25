import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({
  createMeeting: vi.fn(),
  getMeeting: vi.fn(),
  getMeetingForWork: vi.fn(),
  listMeetings: vi.fn(),
  renameMeeting: vi.fn(),
  acceptMeeting: vi.fn(),
  retryMeeting: vi.fn(),
  reviewMeeting: vi.fn(),
  trashMeeting: vi.fn(),
}));
const tus = vi.hoisted(() => ({ getUploadStatus: vi.fn(), getUploadOwner: vi.fn() }));
vi.mock('../../services/meetings/meetingRepository.js', () => repo);
vi.mock('../../services/subtitler/tusService.js', () => tus);

import { meetingsContractRouter } from './meetingsContractRouter.js';

type Handler = (args: Record<string, unknown>) => Promise<{ status: number; body: unknown }>;
const router = meetingsContractRouter as unknown as Record<
  'create' | 'get' | 'retry' | 'review',
  Handler
>;
const req = { user: { id: 'u1' } };
const body = { recordingId: 'r', uploadId: 'up' };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('create', () => {
  it('queues an own upload', async () => {
    tus.getUploadStatus.mockResolvedValue({ exists: true });
    tus.getUploadOwner.mockReturnValue('u1');
    repo.createMeeting.mockResolvedValue({ id: 'm1', slugSuffix: 'abc' });
    expect(await router.create({ req, body })).toEqual({
      status: 202,
      body: { id: 'm1', slugSuffix: 'abc' },
    });
    expect(repo.createMeeting).toHaveBeenCalledWith('u1', body);
  });

  it.each(['someone-else', null])('refuses an upload of %s', async (owner) => {
    tus.getUploadStatus.mockResolvedValue({ exists: true });
    tus.getUploadOwner.mockReturnValue(owner);
    expect((await router.create({ req, body })).status).toBe(404);
    expect(repo.createMeeting).not.toHaveBeenCalled();
  });
});

describe('get', () => {
  it('tells „not ready“ from „not there“', async () => {
    repo.getMeeting.mockResolvedValueOnce('not_ready').mockResolvedValueOnce(null);
    expect((await router.get({ req, params: { ref: 'x' } })).status).toBe(409);
    expect((await router.get({ req, params: { ref: 'x' } })).status).toBe(404);
  });
});

it('retry answers 404 for a stranger and 409 when there is nothing to repeat', async () => {
  repo.retryMeeting.mockResolvedValue(false);
  repo.getMeeting.mockResolvedValueOnce(null).mockResolvedValueOnce('not_ready');
  expect((await router.retry({ req, params: { id: 'x' } })).status).toBe(404);
  expect((await router.retry({ req, params: { id: 'x' } })).status).toBe(409);
});

it('review answers 404 for a stranger and 409 for what cannot be saved', async () => {
  repo.reviewMeeting.mockResolvedValueOnce(null).mockResolvedValueOnce('refused');
  const change = { kind: 'summary', text: 'Neu' };
  expect((await router.review({ req, params: { id: 'x' }, body: change })).status).toBe(404);
  expect((await router.review({ req, params: { id: 'x' }, body: change })).status).toBe(409);
});
