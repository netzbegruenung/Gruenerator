import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { toast, get, requestArtifactShare } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn() },
  get: vi.fn(),
  requestArtifactShare: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('../../components/utils/apiClient', () => ({ default: { get } }));
vi.mock('./ArtifactShareBridge', () => ({ requestArtifactShare }));

import { copyArtifactLink } from './artifactLink';

const target = { kind: 'document' as const, documentId: 'd1', title: 'T', subtype: 'docs' };

beforeEach(() => {
  Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => {}) } });
});
afterEach(() => vi.clearAllMocks());

describe('copyArtifactLink', () => {
  it('says plain „Link kopiert“ when the artifact is shared', async () => {
    get.mockResolvedValue({ data: { share_mode: 'authenticated' } });
    expect(await copyArtifactLink(target)).toBe(true);
    expect(get).toHaveBeenCalledWith('/docs/d1/share');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/office/d1`
    );
    expect(toast.success).toHaveBeenCalledWith('Link kopiert');
  });

  it.each([
    ['private', { data: { share_mode: 'private' } }],
    ['unreadable', null],
  ])('hints and offers „Freigabe ändern“ when %s', async (_name, response) => {
    if (response) get.mockResolvedValue(response);
    else get.mockRejectedValue(new Error('403'));
    await copyArtifactLink(target);
    const [message, options] = toast.success.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(message).toBe('Link kopiert – nur Personen mit Zugriff können ihn öffnen');
    expect(options.action.label).toBe('Freigabe ändern');
    options.action.onClick();
    await vi.waitFor(() => expect(requestArtifactShare).toHaveBeenCalledWith(target));
  });
});
