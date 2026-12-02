import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';

import { ArtifactPanelHeader } from './ArtifactPanelHeader';
import { MarkableImage } from './PanelStage';

import type { SharepicRegion } from '@gruenerator/contracts';

const RECT = { left: 0, top: 0, width: 400, height: 500, right: 400, bottom: 500, x: 0, y: 0 };

function setup(onRegion = vi.fn<(r: SharepicRegion) => void>(), onCancel = vi.fn()) {
  render(
    <MarkableImage drawing page={2} region={null} onRegion={onRegion} onCancel={onCancel}>
      <img alt="Sharepic" src="data:," />
    </MarkableImage>
  );
  const surface = screen.getByLabelText(/Bereich markieren/);
  surface.getBoundingClientRect = () => ({ ...RECT, toJSON: () => ({}) });
  return { surface, onRegion, onCancel };
}

describe('MarkableImage', () => {
  it('turns a drag into a region normalised to the image', () => {
    const { surface, onRegion } = setup();
    fireEvent.pointerDown(surface, { clientX: 40, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(surface, { clientX: 200, clientY: 250, pointerId: 1 });
    fireEvent.pointerUp(surface, { clientX: 200, clientY: 250, pointerId: 1 });
    expect(onRegion).toHaveBeenCalledTimes(1);
    const r = onRegion.mock.calls[0]![0];
    expect(r.page).toBe(2);
    expect(r.x).toBeCloseTo(0.1);
    expect(r.y).toBeCloseTo(0.1);
    expect(r.w).toBeCloseTo(0.4);
    expect(r.h).toBeCloseTo(0.4);
  });

  it('cancels on Escape and prevents the default so the panel stays put', () => {
    const { surface, onCancel } = setup();
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    surface.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('keeps the panel fullscreen when Escape cancels the drawing', () => {
    useArtifactLiveStore.setState({ expanded: true });
    render(<ArtifactPanelHeader kind="doc" title="T" onClose={vi.fn()} />);
    const { surface, onCancel } = setup();
    fireEvent.keyDown(surface, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(useArtifactLiveStore.getState().expanded).toBe(true);
    useArtifactLiveStore.setState({ expanded: false });
  });

  it('leaves Escape alone outside the overlay (e.g. in the composer)', () => {
    const { onCancel } = setup();
    const outside = document.createElement('textarea');
    document.body.appendChild(outside);
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    outside.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('draws by keyboard: centred box, Arrows move, Shift+Arrows resize, Enter saves', () => {
    const { surface, onRegion } = setup();
    expect(document.activeElement).toBe(surface);
    fireEvent.keyDown(surface, { key: 'ArrowRight' });
    fireEvent.keyDown(surface, { key: 'ArrowDown' });
    fireEvent.keyDown(surface, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(surface, { key: 'Enter' });
    const r = onRegion.mock.calls[0]![0];
    expect(r.page).toBe(2);
    expect(r.x).toBeCloseTo(0.32);
    expect(r.y).toBeCloseTo(0.395);
    expect(r.w).toBeCloseTo(0.42);
    expect(r.h).toBeCloseTo(0.25);
  });

  it('shows the hint and a visible Abbrechen button that cancels', () => {
    const { onCancel } = setup();
    expect(screen.getByText('Ziehen oder Pfeiltasten, Enter übernimmt')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('resets a drag on pointercancel', () => {
    const { surface, onRegion } = setup();
    fireEvent.pointerDown(surface, { clientX: 40, clientY: 50, pointerId: 1 });
    fireEvent.pointerCancel(surface, { pointerId: 1 });
    fireEvent.pointerUp(surface, { clientX: 200, clientY: 250, pointerId: 1 });
    expect(onRegion).not.toHaveBeenCalled();
  });

  it('shows the saved region only on its own slide', () => {
    const region = { page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
    const { rerender } = render(
      <MarkableImage drawing={false} page={1} region={region} onRegion={vi.fn()} onCancel={vi.fn()}>
        <img alt="a" src="data:," />
      </MarkableImage>
    );
    expect(screen.getByLabelText('Markierung')).toBeTruthy();
    rerender(
      <MarkableImage drawing={false} page={0} region={region} onRegion={vi.fn()} onCancel={vi.fn()}>
        <img alt="a" src="data:," />
      </MarkableImage>
    );
    expect(screen.queryByLabelText('Markierung')).toBeNull();
  });
});
