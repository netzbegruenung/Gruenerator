import { SITE_AI_EDIT_EVENT } from '@gruenerator/contracts';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const undoAiEdit = vi.fn();
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ sites: { undoAiEdit } }),
}));

const { SiteEditToolUI } = await import('./SiteEditToolUI');

const SITE = '00000000-0000-4000-8000-000000000001';
const result = (key: string) => ({
  ok: true,
  changed: ['b1', 'b2'],
  undo: { siteId: SITE, key },
  note: 'Website geändert',
});

describe('SiteEditToolUI', () => {
  const events: CustomEvent[] = [];
  const onEvent = (e: Event) => events.push(e as CustomEvent);
  beforeEach(() => {
    undoAiEdit.mockReset();
    events.length = 0;
    window.addEventListener(SITE_AI_EDIT_EVENT, onEvent);
  });
  afterEach(() => window.removeEventListener(SITE_AI_EDIT_EVENT, onEvent));

  it('takes the step back and marks every card of the same turn', async () => {
    undoAiEdit.mockResolvedValue({ status: 200, body: { ok: true } });
    render(
      <>
        <SiteEditToolUI toolName="site_bearbeiten" args={{}} result={result('t:1')} />
        <SiteEditToolUI toolName="site_bearbeiten" args={{}} result={result('t:1')} />
      </>
    );
    await userEvent.click(screen.getAllByRole('button', { name: /Zurücknehmen/ })[0]!);
    await waitFor(() => expect(screen.getAllByText('Zurückgenommen')).toHaveLength(2));
    expect(undoAiEdit).toHaveBeenCalledOnce();
    expect(undoAiEdit).toHaveBeenCalledWith({ params: { id: SITE }, body: { undoKey: 't:1' } });
  });

  it('says so when the step can no longer be taken back', async () => {
    undoAiEdit.mockResolvedValue({ status: 410, body: { error: 'gone' } });
    render(<SiteEditToolUI toolName="site_bearbeiten" args={{}} result={result('t:2')} />);
    await userEvent.click(screen.getByRole('button', { name: /Zurücknehmen/ }));
    expect(await screen.findByText(/nicht mehr zurücknehmen/)).toBeInTheDocument();
  });

  it('has no undo button without an undo handle', () => {
    render(<SiteEditToolUI toolName="site_bearbeiten" args={{}} result={{ error: 'invalid' }} />);
    expect(screen.queryByRole('button', { name: /Zurücknehmen/ })).not.toBeInTheDocument();
  });

  it('announces the change to the editor only when the result arrives live', () => {
    const { rerender } = render(
      <SiteEditToolUI toolName="site_bearbeiten" args={{}} result={undefined} />
    );
    rerender(<SiteEditToolUI toolName="site_bearbeiten" args={{}} result={result('t:3')} />);
    rerender(<SiteEditToolUI toolName="site_bearbeiten" args={{}} result={result('t:3')} />);
    expect(events).toHaveLength(1);
    expect(events[0]!.detail).toEqual({ siteId: SITE, changed: ['b1', 'b2'] });

    render(<SiteEditToolUI toolName="site_bearbeiten" args={{}} result={result('t:4')} />);
    expect(events).toHaveLength(1);
  });
});
