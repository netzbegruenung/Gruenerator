import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { PreviewDialog } from './PreviewDialog';

function Host() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Vorschau öffnen</button>
      <PreviewDialog open={open} onOpenChange={setOpen}>
        <p>Inhalt</p>
      </PreviewDialog>
    </>
  );
}

describe('PreviewDialog', () => {
  it('opens as a dialog, traps focus, switches device and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole('button', { name: 'Vorschau öffnen' }));

    const dialog = await screen.findByRole('dialog', { name: 'Vorschau' });
    expect(dialog).toHaveTextContent('Inhalt');

    for (let i = 0; i < 8; i++) await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.click(screen.getByRole('radio', { name: 'Handy' }));
    expect(dialog.querySelector('[data-device="phone"]')).not.toBeNull();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes with the close button', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole('button', { name: 'Vorschau öffnen' }));
    await user.click(await screen.findByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('PreviewDialog live state', () => {
  it('switches between draft and live once there is a live state', async () => {
    const user = userEvent.setup();
    const props = { open: true, onOpenChange: () => {} };
    const { rerender } = render(
      <PreviewDialog {...props}>
        <p>Entwurfsstand</p>
      </PreviewDialog>
    );
    expect(screen.queryByRole('radio', { name: 'Live' })).toBeNull();
    rerender(
      <PreviewDialog {...props} live={<p>Livestand</p>}>
        <p>Entwurfsstand</p>
      </PreviewDialog>
    );
    await user.click(screen.getByRole('radio', { name: 'Live' }));
    expect(screen.getByText('Livestand')).toBeInTheDocument();
    expect(screen.queryByText('Entwurfsstand')).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Entwurf' }));
    expect(screen.getByText('Entwurfsstand')).toBeInTheDocument();
  });
});

describe('PreviewDialog focus return', () => {
  it('returns focus to the opener after Escape', async () => {
    const user = userEvent.setup();
    function Opener() {
      const [open, setOpen] = useState(false);
      const ref = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={ref} onClick={() => setOpen(true)}>
            Vorschau öffnen
          </button>
          <PreviewDialog open={open} onOpenChange={setOpen} returnFocusRef={ref}>
            <p>Inhalt</p>
          </PreviewDialog>
        </>
      );
    }
    render(<Opener />);
    const opener = screen.getByRole('button', { name: 'Vorschau öffnen' });
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(opener);
  });
});
