/**
 * The manual export reads a saved project of the caller, or else an upload the
 * caller created. A client-sent uploadId never names anything else, not even the
 * subtitle cache entry of a project export.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const isUploadOwnedBy = vi.hoisted(() => vi.fn());
const getCachedAssContent = vi.hoisted(() => vi.fn(async () => null));
const getProject = vi.hoisted(() => vi.fn());
const render = vi.hoisted(() => vi.fn(async (_params: { uploadId: string }) => {}));

vi.mock('../tusService.js', () => ({
  isUploadOwnedBy,
  getFilePathFromUploadId: (id: string) => `/tmp/${id}`,
  getOriginalFilename: async () => 'clip.mp4',
  checkFileExists: async () => true,
  markUploadAsProcessed: vi.fn(),
  scheduleImmediateCleanup: vi.fn(),
}));
vi.mock('../index.js', () => ({
  getSubtitlerProjectService: () => ({
    ensureInitialized: async () => {},
    getProject,
    getVideoSource: async () => ({ path: '/tmp/project.mp4' }),
  }),
}));
vi.mock('../assSubtitleService.js', () => ({
  default: class {
    getCachedAssContent = getCachedAssContent;
  },
}));
vi.mock('../backgroundExportService.js', () => ({ processVideoExportInBackground: render }));
vi.mock('../videoUploadService.js', () => ({
  getVideoMetadata: async () => ({ width: 1080, height: 1920, duration: 5 }),
}));
vi.mock('../transcriptionService.js', () => ({ transcribeVideo: vi.fn() }));
vi.mock('../../fonts/brandFonts.js', () => ({ brandFontPath: () => '/tmp/font.ttf' }));
vi.mock('../../../utils/redis/index.js', () => ({ redisClient: { get: vi.fn(), set: vi.fn() } }));
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  const promises = {
    ...actual.promises,
    access: async () => {},
    stat: async () => ({ size: 1 }),
    mkdir: async () => {},
  };
  return { ...actual, default: { ...actual, promises }, promises };
});

const { startSubtitledVideoExport } = await import('../processingJobService.js');

const body = {
  subtitles: [{ start: 0, end: 1, text: 'Hallo' }],
  userId: 'alice',
};

beforeEach(() => vi.clearAllMocks());

describe('startSubtitledVideoExport', () => {
  it('renders an own upload', async () => {
    isUploadOwnedBy.mockResolvedValue(true);
    const result = await startSubtitledVideoExport({ ...body, uploadId: 'mine' });
    expect(result.ok).toBe(true);
    expect(isUploadOwnedBy).toHaveBeenCalledWith('mine', 'alice');
    expect(render).toHaveBeenCalled();
  });

  it('answers a foreign or unstamped upload like a missing one', async () => {
    isUploadOwnedBy.mockResolvedValue(false);
    const result = await startSubtitledVideoExport({ ...body, uploadId: 'theirs' });
    expect(result).toEqual({ ok: false, code: 404, error: 'Video nicht gefunden' });
    expect(render).not.toHaveBeenCalled();
    expect(getCachedAssContent).not.toHaveBeenCalled();
  });

  it('uses the project id, not the sent uploadId, when exporting a saved project', async () => {
    getProject.mockResolvedValue({ video_path: 'a/b/video.mp4', video_filename: 'a.mp4' });
    const result = await startSubtitledVideoExport({
      ...body,
      uploadId: 'theirs',
      projectId: 'project-1',
    });
    expect(result.ok).toBe(true);
    expect(getCachedAssContent).toHaveBeenCalledWith(expect.stringMatching(/^project-1_/));
    expect(render).toHaveBeenCalledWith(expect.objectContaining({ uploadId: 'project-1' }));
  });
});
