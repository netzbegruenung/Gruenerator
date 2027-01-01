/**
 * The floating chat card of the docs editor: a non-modal dialog named „Chat“
 * that closes on Escape and stays mounted while closed, so the thread survives.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe } from '../test-utils';

import { EditorChatPanel } from './EditorChatPanel';

function renderFloating(open: boolean, onClose = vi.fn()) {
  const utils = render(
    <EditorChatPanel open={open} onClose={onClose} closeLabel="Chat schließen" placement="floating">
      <textarea aria-label="Nachricht" />
    </EditorChatPanel>
  );
  return { ...utils, onClose };
}

describe('EditorChatPanel floating', () => {
  it('ist ein benannter Dialog mit Schließen-Knopf', () => {
    const { onClose } = renderFloating(true);
    expect(screen.getByRole('dialog', { name: 'Chat' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chat schließen' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('schließt mit Escape aus dem Inhalt heraus', () => {
    const { onClose } = renderFloating(true);
    fireEvent.keyDown(screen.getByLabelText('Nachricht'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('bleibt geschlossen gemountet', () => {
    renderFloating(false);
    expect(screen.getByRole('dialog', { hidden: true }).className).toBe('hidden');
    expect(screen.getByLabelText('Nachricht')).toBeTruthy();
  });

  it('hat keine axe-Verstöße', async () => {
    const { container } = renderFloating(true);
    expect(await axe(container)).toHaveNoViolations();
  });
});
