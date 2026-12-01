import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';

import { ArtifactPanelHeader } from './ArtifactPanelHeader';
import { SlideshowOverlay } from './SlideshowOverlay';

const renderSlide = vi.fn(async (i: number) => `data:image/png;base64,S${i}`);

afterEach(() => {
  vi.clearAllMocks();
  useArtifactLiveStore.getState().setExpanded(false);
});

async function open(onClose = vi.fn()) {
  render(
    <SlideshowOverlay slideCount={3} renderSlide={renderSlide} startIndex={0} onClose={onClose} />
  );
  await screen.findByLabelText('Folie 1 von 3');
  return onClose;
}

describe('SlideshowOverlay', () => {
  it('is a modal dialog named „Präsentation“', async () => {
    await open();
    const dialog = screen.getByRole('dialog', { name: 'Präsentation' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('pages with arrow keys and stays on slide 1 going left', async () => {
    await open();
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(screen.getByLabelText('Folie 1 von 3')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(await screen.findByLabelText('Folie 2 von 3')).toBeInTheDocument();
  });

  it('pages on click and prefetches the next slide', async () => {
    await open();
    expect(renderSlide).toHaveBeenCalledWith(1);
    await act(async () => {
      fireEvent.click(screen.getByRole('dialog'));
    });
    expect(await screen.findByLabelText('Folie 2 von 3')).toBeInTheDocument();
  });

  it('closes once on Escape and keeps the panel fullscreen', async () => {
    const onClose = await open();
    useArtifactLiveStore.getState().setExpanded(true);
    render(<ArtifactPanelHeader kind="karussell" title="T" onClose={vi.fn()} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useArtifactLiveStore.getState().expanded).toBe(true);
  });
});
