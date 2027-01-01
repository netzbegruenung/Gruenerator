import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import VideoSuccessScreen from './VideoSuccessScreen';

const props = {
  onReset: () => {},
  onEditAgain: () => {},
  isLoading: false,
  onGenerateSocialText: () => {},
  isGeneratingSocialText: false,
  videoUrl: 'http://localhost/v.mp4',
} as const;

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:captions-3');
  URL.revokeObjectURL = vi.fn();
});

describe('VideoSuccessScreen captions (#6269)', () => {
  it('gives the result preview a captions track from the transcript', () => {
    const { container } = render(
      <VideoSuccessScreen {...props} captions={[{ startTime: 0, endTime: 1, text: 'Hallo' }]} />
    );
    const track = container.querySelector('video track[kind="captions"]');
    expect(track?.getAttribute('src')).toBe('blob:captions-3');
  });

  it('renders no track without a transcript', () => {
    const { container } = render(<VideoSuccessScreen {...props} captions={[]} />);
    expect(container.querySelector('video')).not.toBeNull();
    expect(container.querySelector('track')).toBeNull();
  });
});
