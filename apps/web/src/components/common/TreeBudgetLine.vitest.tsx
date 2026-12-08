import { type TreeBudgetStatus } from '@gruenerator/contracts';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { TreeBudgetChip, TreeBudgetLine } from './TreeBudgetLine';

function status(overrides: Partial<TreeBudgetStatus>): TreeBudgetStatus {
  return {
    used: 2.5,
    limit: 10,
    remaining: 7.5,
    resetsAt: '2026-09-19T00:00:00.000Z',
    newsletterBonus: false,
    ...overrides,
  };
}

describe('TreeBudgetLine', () => {
  it('shows the plural sentence with the remaining and total amount', () => {
    render(<TreeBudgetLine status={status({ used: 2.5, limit: 15, remaining: 7.5 })} />);
    expect(screen.getByText('Heute noch 7,5 von 15 Bäumen.')).toBeInTheDocument();
  });

  it('uses the singular "Baum" when exactly one is left', () => {
    render(<TreeBudgetLine status={status({ used: 14, limit: 15, remaining: 1 })} />);
    expect(screen.getByText('Heute noch 1 Baum von 15.')).toBeInTheDocument();
  });

  it('shows the unlimited notice when there is no limit', () => {
    render(<TreeBudgetLine status={status({ limit: null, remaining: null })} />);
    expect(screen.getByText('Unbegrenzt auf dieser Instanz.')).toBeInTheDocument();
  });
});

/**
 * The chip says the same thing as the line, but only while it is worth saying:
 * it is a warning in a toolbar, not a permanent readout.
 */
describe('TreeBudgetChip', () => {
  it('stays away while there is plenty left', () => {
    render(<TreeBudgetChip status={status({ used: 2.5, limit: 10, remaining: 7.5 })} />);
    expect(screen.queryByText(/Heute noch/)).not.toBeInTheDocument();
  });

  it('appears once the balance drops below the threshold', () => {
    render(<TreeBudgetChip status={status({ used: 5.1, limit: 10, remaining: 4.9 })} />);
    expect(screen.getByText('Heute noch 4,9 von 10 Bäumen.')).toBeInTheDocument();
  });

  it('is still there on the last Baum and on none at all', () => {
    const { unmount } = render(<TreeBudgetChip status={status({ used: 9, remaining: 1 })} />);
    expect(screen.getByText('Heute noch 1 Baum von 10.')).toBeInTheDocument();
    unmount();

    render(<TreeBudgetChip status={status({ used: 10, remaining: 0 })} />);
    expect(screen.getByText('Heute noch 0 von 10 Bäumen.')).toBeInTheDocument();
  });

  it('stays away on an unlimited instance — there is nothing to run out of', () => {
    render(<TreeBudgetChip status={status({ limit: null, remaining: null })} />);
    expect(screen.queryByText(/Unbegrenzt/)).not.toBeInTheDocument();
  });
});

describe('TreeBudgetChip tooltip (WCAG 1.4.13)', () => {
  const lowStatus = status({ used: 9.5, limit: 10, remaining: 0.5 });

  it('survives the pointer crossing the gap onto the tooltip', async () => {
    render(<TreeBudgetChip status={lowStatus} />);
    const wrapper = screen.getByText('0,5').closest('div') as HTMLElement;

    fireEvent.mouseEnter(wrapper);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    // leave the chip, cross the gap, arrive on the tooltip (inside the wrapper)
    fireEvent.mouseLeave(wrapper);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.mouseEnter(wrapper);
    await new Promise((r) => setTimeout(r, 250));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.mouseLeave(wrapper);
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
  });

  it('closes with Escape', async () => {
    const user = userEvent.setup();
    render(<TreeBudgetChip status={lowStatus} />);
    await user.hover(screen.getByText('0,5'));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});
