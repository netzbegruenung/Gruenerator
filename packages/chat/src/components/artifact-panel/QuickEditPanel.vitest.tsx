import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';

import { QuickEditPanel } from './QuickEditPanel';

const applySharepicOps = vi.fn();

const event = (version: number) => ({
  variantId: '',
  canvasId: 'c1',
  version,
  canvasType: 'dreizeilen',
  state: { line1: 'Neu', line2: 'Zwei', line3: 'Drei' },
  summary: 'Schnellbearbeitung',
});

function setup(mode: 'text' | 'background' = 'text') {
  const onClose = vi.fn();
  render(
    <QuickEditPanel
      variantId="v1"
      canvasId="c1"
      canvasType="dreizeilen"
      mode={mode}
      values={{ line1: 'Eins', line2: 'Zwei', line3: 'Drei' }}
      onClose={onClose}
    />
  );
  return { onClose };
}

describe('QuickEditPanel', () => {
  beforeEach(() => {
    applySharepicOps.mockReset().mockResolvedValue({ ok: true, event: event(4) });
    useChatConfigStore.setState({ applySharepicOps });
    useSharepicLiveStore.setState({ entries: {}, activeVariant: null });
  });

  it('sends one set-text op per changed field and nothing for unchanged ones', async () => {
    const { onClose } = setup();
    fireEvent.change(screen.getByLabelText('Erste Zeile'), { target: { value: 'Neu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(applySharepicOps).toHaveBeenCalledTimes(1));
    expect(applySharepicOps).toHaveBeenCalledWith('c1', {
      canvasType: 'dreizeilen',
      operations: [{ kind: 'set-text', field: 'line1', label: 'Erste Zeile', value: 'Neu' }],
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('clears the marked region once the edit is saved', async () => {
    useSharepicLiveStore
      .getState()
      .setMarkedRegion({ page: 0, x: 0.1, y: 0.1, w: 0.2, h: 0.2 } as never);
    setup();
    fireEvent.change(screen.getByLabelText('Erste Zeile'), { target: { value: 'Neu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(useSharepicLiveStore.getState().markedRegion).toBeNull());
  });

  it('lifts the live head to the new version through the shared update handler', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('Erste Zeile'), { target: { value: 'Neu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(useSharepicLiveStore.getState().entries.v1?.version).toBe(4));
  });

  it('sends nothing when no field changed', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
    expect(applySharepicOps).not.toHaveBeenCalled();
  });

  it('background mode sends a set-background-image query', async () => {
    setup('background');
    fireEvent.change(screen.getByLabelText('Neues Hintergrundbild'), {
      target: { value: 'Windrad im Sonnenuntergang' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() =>
      expect(applySharepicOps).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({
          operations: [{ kind: 'set-background-image', query: 'Windrad im Sonnenuntergang' }],
        })
      )
    );
  });

  it('shows the server reason and stays open on a rejected edit', async () => {
    applySharepicOps.mockResolvedValue({ ok: false, error: 'Feld unbekannt.' });
    const { onClose } = setup();
    fireEvent.change(screen.getByLabelText('Erste Zeile'), { target: { value: 'Neu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(await screen.findByText('Feld unbekannt.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
