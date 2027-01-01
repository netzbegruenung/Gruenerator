import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./LiveSubtitlePreview', () => ({ default: () => null }));
vi.mock('./Timeline', () => ({ default: () => null }));

const { default: SubtitleEditor } = await import('./SubtitleEditor');

const baseProps = {
  videoUrl: 'http://localhost/v.mp4',
  onSegmentsChange: () => {},
  uploadId: 'u1',
  subtitlePreference: 'manual',
  onExportSuccess: () => {},
  isExporting: false,
  onExportComplete: () => {},
} as const;

describe('SubtitleEditor captions track', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:captions-1');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it('renders a German captions track with a blob src when segments have text', () => {
    const { container, unmount } = render(
      <SubtitleEditor
        {...baseProps}
        segments={[{ id: 1, startTime: 0, endTime: 1, text: 'Hallo' }]}
      />
    );
    const track = container.querySelector('video track[kind="captions"]');
    expect(track).not.toBeNull();
    expect(track?.getAttribute('src')).toBe('blob:captions-1');
    expect(track?.getAttribute('srclang')).toBe('de');
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:captions-1');
  });

  it('renders no track when no segment has text', () => {
    const { container } = render(
      <SubtitleEditor {...baseProps} segments={[{ id: 1, startTime: 0, endTime: 1, text: ' ' }]} />
    );
    expect(container.querySelector('video')).not.toBeNull();
    expect(container.querySelector('track')).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
