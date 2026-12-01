import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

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
    const { onCancel } = setup();
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalled();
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
