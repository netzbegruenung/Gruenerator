import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../../stores/sharepicReviewStore';

import { CreatorQuickEditPanel } from './CreatorQuickEditPanel';

const quickEdit = vi.fn();

const spec = {
  locale: 'de-DE',
  slides: [
    {
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      logo: false,
      items: [
        { type: 'headline', lines: ['Mehr Busse', 'für alle'] },
        { type: 'text', text: 'Jetzt.' },
      ],
    },
  ],
};
const props = { creatorSpec: spec, attributions: [null] };

function setup(mode: 'text' | 'background' | 'size' = 'text', canvasBound = false) {
  const onClose = vi.fn();
  render(
    <CreatorQuickEditPanel
      threadId="t1"
      variantId="v1"
      props={props}
      mode={mode}
      canvasType="freeform"
      canvasBound={canvasBound}
      onClose={onClose}
    />
  );
  return { onClose };
}

describe('CreatorQuickEditPanel', () => {
  beforeEach(() => {
    quickEdit.mockReset().mockResolvedValue({
      ok: true,
      result: { creatorSpec: spec, attributions: [null] },
    });
    useChatConfigStore.setState({ quickEditCreatorSharepic: quickEdit });
    useSharepicLiveStore.setState({ entries: {}, activeVariant: null });
    useSharepicReviewStore.setState({ reviewed: {}, checking: {} });
  });

  it('takes its fields from the creator spec', () => {
    setup();
    expect(screen.getByLabelText('Überschrift')).toHaveValue('Mehr Busse\nfür alle');
    expect(screen.getByLabelText('Text')).toHaveValue('Jetzt.');
  });

  it('sends one patch entry per changed field and nothing for the others', async () => {
    const { onClose } = setup();
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Heute.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(quickEdit).toHaveBeenCalledTimes(1));
    expect(quickEdit).toHaveBeenCalledWith('t1', 'v1', { texts: [{ item: 1, text: 'Heute.' }] });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('shows the saved spec through the reviewed props', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Heute.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(useSharepicReviewStore.getState().reviewed.v1).toBeDefined());
  });

  it('background mode sends the query, never a URL', async () => {
    setup('background');
    fireEvent.change(screen.getByLabelText('Neues Hintergrundbild'), {
      target: { value: 'Windrad im Abendlicht' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() =>
      expect(quickEdit).toHaveBeenCalledWith('t1', 'v1', {
        background: { query: 'Windrad im Abendlicht' },
      })
    );
  });

  // #6220
  it('size mode offers the four sizes with the current one checked', () => {
    setup('size');
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByRole('radio', { name: /4:5/ })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
  });

  it('size mode sends only the size', async () => {
    const { onClose } = setup('size');
    fireEvent.click(screen.getByRole('radio', { name: /9:16/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(quickEdit).toHaveBeenCalledWith('t1', 'v1', { size: '9:16' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('lets go of the canvas entry when the server detached the canvas', async () => {
    useSharepicLiveStore.getState().upsertEntry('v1', { canvasId: 'c1' });
    quickEdit.mockResolvedValue({
      ok: true,
      result: { creatorSpec: spec, attributions: [null], editorChangesDropped: true },
    });
    setup();
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Heute.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(useSharepicLiveStore.getState().entries.v1).toBeUndefined());
  });

  it('shows the server reason and stays open on a rejected edit', async () => {
    quickEdit.mockResolvedValue({ ok: false, error: 'Kein passendes Hintergrundbild gefunden.' });
    const { onClose } = setup('background');
    fireEvent.change(screen.getByLabelText('Neues Hintergrundbild'), {
      target: { value: 'xyzzy' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(await screen.findByText('Kein passendes Hintergrundbild gefunden.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sends nothing when no field changed', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
  });

  it('says what happens to editor changes when the sharepic is a canvas', () => {
    setup('text', true);
    expect(screen.getByText(/im Editor bearbeitet/)).toBeInTheDocument();
  });

  // #6572: the canvas the chat saved follows the edit unless the editor changed it.
  it('saves the edited sharepic into the canvas the server kept', async () => {
    const saveSharepic = vi.fn().mockResolvedValue('c1');
    quickEdit.mockResolvedValue({
      ok: true,
      result: { creatorSpec: spec, attributions: [null], followingCanvasId: 'c1' },
    });
    useChatConfigStore.setState({ quickEditCreatorSharepic: quickEdit, saveSharepic });
    setup('text', true);
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Heute.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(saveSharepic).toHaveBeenCalledTimes(1));
    expect(saveSharepic.mock.calls[0][0]).toMatchObject({
      id: 'v1',
      canvasId: 'c1',
      initialProps: { creatorSpec: spec },
    });
  });

  it('saves no canvas once the server let go of it', async () => {
    const saveSharepic = vi.fn();
    quickEdit.mockResolvedValue({
      ok: true,
      result: { creatorSpec: spec, attributions: [null], editorChangesDropped: true },
    });
    useChatConfigStore.setState({ quickEditCreatorSharepic: quickEdit, saveSharepic });
    const { onClose } = setup('text', true);
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Heute.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saveSharepic).not.toHaveBeenCalled();
  });

  it('shows no note for a sharepic without canvas', () => {
    setup();
    expect(screen.queryByText(/im Editor bearbeitet/)).toBeNull();
  });

  it('disables saving while an edited field is empty', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
  });
});
