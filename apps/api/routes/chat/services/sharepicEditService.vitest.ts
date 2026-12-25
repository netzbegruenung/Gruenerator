import { getSharepicTemplateDescriptor } from '@gruenerator/contracts';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { appendRejectedOpsNote, applySharepicOpsToCanvas } from './sharepicEditService.js';

import type { SSEWriter } from './sseHelpers.js';

const {
  mockSelectBestImage,
  mockApplyPatch,
  mockInsertVersion,
  mockUploadMediaFile,
  mockFindLibraryShareToken,
} = vi.hoisted(() => ({
  mockSelectBestImage: vi.fn(),
  mockApplyPatch: vi.fn(),
  mockInsertVersion: vi.fn(),
  mockUploadMediaFile: vi.fn(),
  mockFindLibraryShareToken: vi.fn(),
}));

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: vi.fn() }),
}));
vi.mock('../../../services/image/ImageSelectionService.js', () => ({
  default: {
    selectBestImage: mockSelectBestImage,
    stockImagePath: (filename: string) => `/stock/${filename}`,
  },
}));
vi.mock('../../../services/sharedMediaService.js', () => ({
  getSharedMediaService: () => ({
    uploadMediaFile: mockUploadMediaFile,
    findLibraryShareToken: mockFindLibraryShareToken,
  }),
}));
vi.mock('sharp', () => {
  const pipeline = {
    rotate: () => pipeline,
    resize: () => pipeline,
    jpeg: () => pipeline,
    toBuffer: async () => Buffer.from('jpeg'),
  };
  return { default: () => pipeline };
});
vi.mock('../../../services/canvas/canvasStateService.js', () => ({
  applyCanvasStatePatch: mockApplyPatch,
  applyDeckChanges: vi.fn(),
  getCurrentCanvasState: vi.fn(),
  seedCanvasPages: vi.fn(),
}));
vi.mock('../../../services/canvas/canvasVersionRepository.js', () => ({
  insertCanvasVersion: mockInsertVersion,
  listCanvasVersions: vi.fn(),
}));

const reply =
  'Den CTA auf „Kostenlos anmelden" aktualisiert und den Hintergrund zu hellem Creme geändert.';

describe('appendRejectedOpsNote', () => {
  it('leaves a fully applied edit alone', () => {
    expect(appendRejectedOpsNote(reply, [])).toBe(reply);
  });

  it('names what did NOT land when only part of the edit applied', () => {
    // The live case: set-text applied, set-background-color was rejected by the
    // template — and the reply claimed both.
    const out = appendRejectedOpsNote(reply, [
      {
        kind: 'set-background-color',
        reason: 'Operation "set-background-color" wird von dreizeilen-overlay-at nicht unterstützt',
      },
    ]);

    expect(out.startsWith(reply)).toBe(true);
    expect(out).toContain('Nicht übernommen');
    expect(out).toContain('dreizeilen-overlay-at');
  });

  it('collapses duplicate reasons', () => {
    const out = appendRejectedOpsNote(reply, [
      { kind: 'set-background-color', reason: 'Vorlage unterstützt das nicht' },
      { kind: 'set-element-color', reason: 'Vorlage unterstützt das nicht' },
    ]);

    expect(out.match(/Vorlage unterstützt das nicht/g)).toHaveLength(1);
  });
});

describe('applySharepicOpsToCanvas — failed background lookup (#3290)', () => {
  const descriptor = getSharepicTemplateDescriptor('dreizeilen');
  if (!descriptor) throw new Error('dreizeilen descriptor missing');
  const sse = { send: vi.fn() } as unknown as SSEWriter;
  const base = {
    canvasId: 'c1',
    variantId: 'v1',
    canvasType: 'dreizeilen',
    descriptor,
    state: { line1: 'Alt', currentImageSrc: '/alt.jpg' },
    summary: 'Text und Hintergrund',
    userId: 'u1',
    sse,
  };
  const setText = { kind: 'set-text', field: 'line1', label: 'Erste Zeile', value: 'Neu' } as const;
  const setImage = { kind: 'set-background-image', query: 'Windräder im Sonnenuntergang' } as const;

  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertVersion.mockResolvedValue(2);
    mockUploadMediaFile.mockResolvedValue({ shareToken: 'tok123' });
    mockFindLibraryShareToken.mockResolvedValue(null);
  });

  it('reuses the Mediathek entry when the same stock photo is picked again', async () => {
    mockSelectBestImage.mockResolvedValue({ selectedImage: { filename: 'wind.jpg' } });
    mockFindLibraryShareToken.mockResolvedValue('old456');

    const outcome = await applySharepicOpsToCanvas({ ...base, operations: [setImage] });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.newState.currentImageSrc).toBe('/api/share/old456/download');
    expect(mockUploadMediaFile).not.toHaveBeenCalled();
  });

  it('reports the background as not applied when no stock image is found', async () => {
    mockSelectBestImage.mockRejectedValue(new Error('no candidates'));

    const outcome = await applySharepicOpsToCanvas({ ...base, operations: [setText, setImage] });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.appliedKinds).toEqual(['set-text']);
    expect(outcome.rejected).toEqual([
      { kind: 'set-background-image', reason: expect.stringContaining('Hintergrundbild') },
    ]);
    expect(outcome.newState.currentImageSrc).toBe('/alt.jpg');
    expect(appendRejectedOpsNote('Fertig.', outcome.rejected)).toContain('Nicht übernommen');
  });

  it('fails the whole edit when the background was the only change', async () => {
    mockSelectBestImage.mockRejectedValue(new Error('no candidates'));

    const outcome = await applySharepicOpsToCanvas({ ...base, operations: [setImage] });

    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain('Hintergrundbild');
    expect(mockApplyPatch).not.toHaveBeenCalled();
    expect(sse.send).not.toHaveBeenCalled();
  });

  it('keeps the background in applied when the lookup succeeds', async () => {
    mockSelectBestImage.mockResolvedValue({ selectedImage: { filename: 'wind.jpg' } });

    const outcome = await applySharepicOpsToCanvas({ ...base, operations: [setText, setImage] });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.appliedKinds).toEqual(['set-text', 'set-background-image']);
    expect(outcome.rejected).toEqual([]);
    expect(outcome.newState.currentImageSrc).toBe('/api/share/tok123/download');
  });

  it('sends the state it read as the base of the patch (#5765)', async () => {
    await applySharepicOpsToCanvas({ ...base, operations: [setText] });

    expect(mockApplyPatch).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ line1: 'Neu' }),
      expect.objectContaining({ base: { line1: 'Alt' } })
    );
  });

  it('saves the picked background to the Mediathek', async () => {
    mockSelectBestImage.mockResolvedValue({
      selectedImage: { filename: 'wind.jpg', alt_text: 'Windräder' },
    });

    await applySharepicOpsToCanvas({ ...base, operations: [setImage] });

    expect(mockUploadMediaFile).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ uploadSource: 'canvas-editor', altText: 'Windräder' })
    );
  });

  it('falls back to the stock URL when the Mediathek upload fails', async () => {
    mockSelectBestImage.mockResolvedValue({ selectedImage: { filename: 'wind.jpg' } });
    mockUploadMediaFile.mockRejectedValue(new Error('quota'));

    const outcome = await applySharepicOpsToCanvas({ ...base, operations: [setImage] });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.appliedKinds).toEqual(['set-background-image']);
    expect(outcome.newState.currentImageSrc).toBe('/api/image-picker/stock-image/wind.jpg');
  });
});

describe('applySharepicOpsToCanvas — alt text of the swapped photo', () => {
  const descriptor = getSharepicTemplateDescriptor('dreizeilen');
  if (!descriptor) throw new Error('dreizeilen descriptor missing');
  const sse = { send: vi.fn() } as unknown as SSEWriter;
  const base = {
    canvasId: 'c1',
    variantId: 'v1',
    canvasType: 'dreizeilen',
    descriptor,
    state: { line1: 'Alt', currentImageSrc: '/alt.jpg', currentImageAlt: 'Ein Windrad' },
    summary: 'Hintergrund',
    userId: 'u1',
    sse,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertVersion.mockResolvedValue(2);
    mockFindLibraryShareToken.mockResolvedValue('tok');
  });

  // Hocuspocus delivers this write as remote state, which the editor does not clear.
  it('blanks the alt text when the chat puts another photo on the page', async () => {
    mockSelectBestImage.mockResolvedValue({ selectedImage: { filename: 'rad.jpg' } });

    const outcome = await applySharepicOpsToCanvas({
      ...base,
      operations: [{ kind: 'set-background-image', query: 'Radweg' }],
    });

    expect(outcome.ok).toBe(true);
    expect(mockApplyPatch.mock.calls[0]![1]).toMatchObject({ currentImageAlt: '' });
    expect(mockInsertVersion.mock.calls[0]![0].state.currentImageAlt).toBe('');
  });

  it('keeps the alt text when the photo stays', async () => {
    const outcome = await applySharepicOpsToCanvas({
      ...base,
      operations: [{ kind: 'set-text', field: 'line1', label: 'Erste Zeile', value: 'Neu' }],
    });

    expect(outcome.ok).toBe(true);
    expect(mockApplyPatch.mock.calls[0]![1]).not.toHaveProperty('currentImageAlt');
    expect(mockInsertVersion.mock.calls[0]![0].state.currentImageAlt).toBe('Ein Windrad');
  });
});
