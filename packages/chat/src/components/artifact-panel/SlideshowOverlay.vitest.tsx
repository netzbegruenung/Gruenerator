import { Announcer } from '@gruenerator/ui';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';

import { ArtifactPanelHeader } from './ArtifactPanelHeader';
import { SlideshowOverlay } from './SlideshowOverlay';

const renderSlide = vi.fn(async (i: number) => `data:image/png;base64,S${i}`);

afterEach(() => {
  vi.clearAllMocks();
  useArtifactLiveStore.getState().setExpanded(false);
});

async function open(
  onClose = vi.fn(),
  extra: Partial<ComponentProps<typeof SlideshowOverlay>> = {}
) {
  render(
    <SlideshowOverlay
      slideCount={3}
      renderSlide={renderSlide}
      startIndex={0}
      onClose={onClose}
      {...extra}
    />
  );
  await screen.findByAltText('Folie 1 von 3');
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
    expect(screen.getByAltText('Folie 1 von 3')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(await screen.findByAltText('Folie 2 von 3')).toBeInTheDocument();
  });

  it('pages on click and prefetches the next slide', async () => {
    await open();
    expect(renderSlide).toHaveBeenCalledWith(1);
    await act(async () => {
      fireEvent.click(screen.getByRole('dialog'));
    });
    expect(await screen.findByAltText('Folie 2 von 3')).toBeInTheDocument();
  });

  it('closes once on Escape and keeps the panel fullscreen', async () => {
    const onClose = await open();
    useArtifactLiveStore.getState().setExpanded(true);
    render(<ArtifactPanelHeader kind="karussell" title="T" onClose={vi.fn()} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useArtifactLiveStore.getState().expanded).toBe(true);
  });

  it('moves focus into the dialog and returns it to the given target on close', async () => {
    const target = document.createElement('button');
    document.body.appendChild(target);
    const view = render(
      <SlideshowOverlay
        slideCount={3}
        renderSlide={renderSlide}
        startIndex={0}
        onClose={vi.fn()}
        returnFocusTo={() => target}
      />
    );
    await screen.findByAltText('Folie 1 von 3');
    expect(screen.getByRole('dialog')).toHaveFocus();
    view.unmount();
    expect(target).toHaveFocus();
    target.remove();
  });

  it('traps Tab and pulls stray focus back into the dialog', async () => {
    await open();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    const dialog = screen.getByRole('dialog');
    outside.focus();
    expect(dialog).toHaveFocus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(dialog).toHaveFocus();
    outside.remove();
  });

  it('requests each slide once and retries a failure once', async () => {
    const fn = vi
      .fn<(i: number) => Promise<string | null>>()
      .mockImplementation(async (i) => `data:image/png;base64,S${i}`);
    fn.mockImplementationOnce(async () => null);
    await open(vi.fn(), { renderSlide: fn });
    // slide 0 failed once, retried; slide 1 prefetched once
    expect(fn.mock.calls.filter(([i]) => i === 0)).toHaveLength(2);
    expect(fn.mock.calls.filter(([i]) => i === 1)).toHaveLength(1);
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    await screen.findByAltText('Folie 2 von 3');
    expect(fn.mock.calls.filter(([i]) => i === 1)).toHaveLength(1);
  });

  it('drops cached slides when the renderer changes', async () => {
    const first = vi.fn(async () => 'data:image/png;base64,OLD');
    const second = vi.fn(async () => 'data:image/png;base64,NEW');
    const view = render(
      <SlideshowOverlay slideCount={2} renderSlide={first} startIndex={0} onClose={vi.fn()} />
    );
    expect((await screen.findByAltText('Folie 1 von 2')).getAttribute('src')).toContain('OLD');
    view.rerender(
      <SlideshowOverlay slideCount={2} renderSlide={second} startIndex={0} onClose={vi.fn()} />
    );
    await waitFor(() =>
      expect(screen.getByAltText('Folie 1 von 2').getAttribute('src')).toContain('NEW')
    );
  });

  it('announces the slide and does not let clicks bubble out', async () => {
    const outer = vi.fn();
    render(
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div onClick={outer}>
        <Announcer />
        <SlideshowOverlay
          slideCount={3}
          renderSlide={renderSlide}
          startIndex={0}
          onClose={vi.fn()}
        />
      </div>
    );
    await screen.findByAltText('Folie 1 von 3');
    fireEvent.click(screen.getByRole('dialog'));
    await screen.findByAltText('Folie 2 von 3');
    await waitFor(() =>
      expect(document.querySelector('[data-announcer="polite"]')).toHaveTextContent('Folie 2 von 3')
    );
    expect(outer).not.toHaveBeenCalled();
  });

  describe('fullscreen', () => {
    afterEach(() => {
      delete (HTMLElement.prototype as { requestFullscreen?: unknown }).requestFullscreen;
      Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
    });

    it('stays a fixed overlay when requestFullscreen rejects', async () => {
      HTMLElement.prototype.requestFullscreen = vi.fn().mockRejectedValue(new Error('denied'));
      const onClose = await open();
      await act(async () => {});
      expect(screen.getByRole('dialog')).toHaveClass('fixed');
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(onClose).not.toHaveBeenCalled();
    });

    it('closes when the user leaves fullscreen', async () => {
      HTMLElement.prototype.requestFullscreen = vi.fn().mockResolvedValue(undefined);
      const onClose = await open();
      await act(async () => {});
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
