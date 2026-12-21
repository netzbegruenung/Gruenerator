import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { SidePanel } from './SidePanel';

const sheet = () => screen.getByRole('complementary', { name: 'Einstellungen' });
const height = () => sheet().style.getPropertyValue('--sheet-h');

/** A drag on the handle from `from` to `to` (clientY), on a sheet of the given height. */
function drag(sheetHeight: number, from: number, to: number) {
  vi.spyOn(sheet(), 'getBoundingClientRect').mockReturnValue({ height: sheetHeight } as DOMRect);
  const handle = screen.getByRole('button', { name: /^(Größer|Kleiner)$/ });
  fireEvent.pointerDown(handle, { clientY: from, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientY: to, pointerId: 1 });
  fireEvent.pointerUp(handle, { clientY: to, pointerId: 1 });
}

function renderPanel(props: { full?: boolean } = {}) {
  const onClose = vi.fn();
  render(
    <SidePanel label="Einstellungen" onClose={onClose} {...props}>
      <p>Inhalt</p>
    </SidePanel>
  );
  return onClose;
}

// jsdom has no pointer capture.
beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
});

describe('SidePanel (sheet on a phone)', () => {
  it('starts at half the height; a tap on the handle makes it full and back', async () => {
    renderPanel();
    expect(height()).toBe('50dvh');
    await userEvent.click(screen.getByRole('button', { name: 'Größer' }));
    expect(height()).toContain('100dvh');
    await userEvent.click(screen.getByRole('button', { name: 'Kleiner' }));
    expect(height()).toBe('50dvh');
  });

  it('the chat starts at the full height', () => {
    renderPanel({ full: true });
    expect(height()).toContain('100dvh');
  });

  it('dragged up past two thirds it goes full, dragged far down it closes', () => {
    const onClose = renderPanel();
    // jsdom's window is 768px high: from 384px to 600px is 78 %.
    drag(384, 500, 284);
    expect(height()).toContain('100dvh');
    expect(onClose).not.toHaveBeenCalled();
    drag(600, 200, 650);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Escape closes it', async () => {
    const onClose = renderPanel();
    screen.getByRole('button', { name: 'Größer' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('a tap on the dimmed page behind closes it', async () => {
    const onClose = renderPanel();
    await userEvent.click(document.querySelector<HTMLElement>('[data-sheet-backdrop]')!);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
