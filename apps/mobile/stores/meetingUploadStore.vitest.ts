import { type QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type AuthState = { user: { id: string } | null };
const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  create: vi.fn(),
  deleted: vi.fn(),
  auth: null as ((state: unknown, previous: unknown) => void) | null,
}));

vi.mock('../services/audioUpload', () => ({ uploadAudio: mocks.upload }));
vi.mock('../services/documentPicker', () => ({ discardRecording: mocks.deleted }));
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ meetings: { create: mocks.create } }),
}));
vi.mock('@gruenerator/shared/stores', () => ({
  useAuthStore: {
    subscribe: (listener: typeof mocks.auth) => {
      mocks.auth = listener;
    },
  },
}));

const { sendMeetingUpload, useMeetingUploads } = await import('./meetingUploadStore');

const invalidateQueries = vi.fn(() => Promise.resolve());
const client = { invalidateQueries } as unknown as QueryClient;
const file = {
  uri: 'file:///cache/a.m4a',
  name: 'a.m4a',
  mimeType: 'audio/x-m4a',
  size: 9,
  lastModified: Date.parse('2026-12-20T10:00:00.000Z'),
};
const uploads = () => useMeetingUploads.getState().uploads;
const signedInAs = (state: AuthState, previous: AuthState) => mocks.auth?.(state, previous);

beforeEach(() => {
  vi.clearAllMocks();
  useMeetingUploads.setState({ uploads: [] });
  mocks.upload.mockResolvedValue('up1');
  mocks.create.mockResolvedValue({ status: 202 });
});

describe('sendMeetingUpload', () => {
  it('creates the meeting, refreshes the list and deletes the copy', async () => {
    await sendMeetingUpload(client, { id: 'r1', file });
    expect(mocks.create).toHaveBeenCalledWith({
      body: {
        recordingId: 'r1',
        uploadId: 'up1',
        source: 'upload',
        startedAt: '2026-12-20T10:00:00.000Z',
        durationSeconds: null,
        consent: true,
      },
    });
    expect(invalidateQueries).toHaveBeenCalledOnce();
    expect(uploads()).toEqual([]);
    expect(mocks.deleted).toHaveBeenCalledOnce();
  });

  it('keeps a failed upload and sends it again under the same id', async () => {
    mocks.upload.mockRejectedValueOnce(new Error('Der Upload ist abgebrochen.'));
    await sendMeetingUpload(client, { id: 'r1', file });
    expect(uploads()).toMatchObject([{ id: 'r1', error: 'Der Upload ist abgebrochen.' }]);
    expect(mocks.deleted).not.toHaveBeenCalled();

    await sendMeetingUpload(client, uploads()[0]!);
    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({ body: { recordingId: 'r1' } });
    expect(uploads()).toEqual([]);
  });

  it('drops everything when somebody signs out, and creates no meeting', async () => {
    let finish: (id: string) => void = () => {};
    mocks.upload.mockReturnValueOnce(new Promise<string>((resolve) => (finish = resolve)));
    const sending = sendMeetingUpload(client, { id: 'r1', file });
    expect(uploads()).toHaveLength(1);
    signedInAs({ user: null }, { user: { id: 'u1' } });
    expect(uploads()).toEqual([]);
    finish('up1');
    await sending;
    expect(mocks.create).not.toHaveBeenCalled();
    expect(uploads()).toEqual([]);
  });
});
