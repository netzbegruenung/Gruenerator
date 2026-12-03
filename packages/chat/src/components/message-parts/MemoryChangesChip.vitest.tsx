import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { axe } from '../../test-utils';

import { MemoryChangesChip } from './MemoryChangesChip';

const memoryRemove = vi.hoisted(() => vi.fn());

vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getContractsClient: () => ({ memory: { remove: memoryRemove } }),
}));

/**
 * „Von selbst merken" never writes without showing it: every entry the review
 * wrote is listed under the answer with „Vergessen", plus the way to the
 * settings.
 */
const CHANGES = [
  { id: 'm1', kind: 'fakt' as const, text: 'Ist Stadträtin in Köln.', action: 'added' as const },
  { id: 'm2', kind: 'anweisung' as const, text: 'Immer duzen.', action: 'replaced' as const },
];

describe('MemoryChangesChip', () => {
  it('lists each entry with „Vergessen", says „Angepasst" for a replace, links to the settings', async () => {
    const onManage = vi.fn();
    const { container } = render(
      <MemoryChangesChip changes={CHANGES} onManageMemories={onManage} />
    );
    expect(screen.getByText('Gemerkt: Ist Stadträtin in Köln.')).toBeInTheDocument();
    // A reworded entry is not „gemerkt" — it says what happened to it.
    expect(screen.getByText('Angepasst: Immer duzen.')).toBeInTheDocument();
    expect(screen.queryByText('Gemerkt: Immer duzen.')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Erinnerung vergessen' })).toHaveLength(2);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Erinnerungen verwalten' }));
    expect(onManage).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('forgets an entry through the memory endpoint', async () => {
    memoryRemove.mockResolvedValueOnce({ status: 200, body: { success: true } });
    render(<MemoryChangesChip changes={[CHANGES[0]]} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Erinnerung vergessen' }));
    expect(memoryRemove).toHaveBeenCalledWith({ params: { id: 'm1' }, body: {} });
    expect(await screen.findByRole('status')).toHaveTextContent('Vergessen');
  });

  it('renders nothing for an empty list and hides the link without a host', () => {
    const { container } = render(<MemoryChangesChip changes={[]} />);
    expect(container).toBeEmptyDOMElement();
    render(<MemoryChangesChip changes={[CHANGES[0]]} />);
    expect(
      screen.queryByRole('button', { name: 'Erinnerungen verwalten' })
    ).not.toBeInTheDocument();
  });
});
