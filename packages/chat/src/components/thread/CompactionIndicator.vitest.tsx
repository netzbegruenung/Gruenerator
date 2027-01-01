import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAgentStore } from '../../stores/chatStore';
import { axe } from '../../test-utils';

import { CompactionIndicator } from './CompactionIndicator';

const SUMMARY = '- Anliegen: Pressemitteilung zu Solarenergie [1]\n- Offen: Zitat fehlt';

function seed(summary: string | null, currentThreadId = 'thread-a') {
  useAgentStore.setState({
    currentThreadId,
    compactionState: { summary, compactedUpToMessageId: null, compactionUpdatedAt: null },
  });
}

const trigger = () => screen.getByRole('button', { name: 'Älterer Verlauf zusammengefasst' });

describe('CompactionIndicator', () => {
  beforeEach(() => seed(null));

  it('renders nothing without a summary', () => {
    const { container } = render(<CompactionIndicator />);
    expect(container).toBeEmptyDOMElement();
  });

  it('opens and closes by keyboard and keeps focus on the button', async () => {
    seed(SUMMARY);
    const user = userEvent.setup();
    render(<CompactionIndicator />);
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();

    await user.tab();
    await user.keyboard('{Enter}');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(trigger()).toHaveFocus();
    const region = screen.getByRole('region', { name: 'Zusammenfassung des älteren Verlaufs' });
    expect(region).toHaveTextContent('Pressemitteilung zu Solarenergie');
    expect(region).not.toHaveTextContent('[1]');
    expect(screen.getByText(/nur das Modell liest/)).toBeInTheDocument();

    await user.tab();
    expect(region).toHaveFocus();

    await user.tab({ shift: true });
    await user.keyboard(' ');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('is closed again after switching threads', async () => {
    seed(SUMMARY);
    const user = userEvent.setup();
    render(<CompactionIndicator />);
    await user.click(trigger());

    act(() => seed('- Anliegen: etwas anderes', 'thread-b'));
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('has no axe violations, closed and open', async () => {
    seed(SUMMARY);
    const user = userEvent.setup();
    const { container } = render(<CompactionIndicator />);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(trigger());
    expect(await axe(container)).toHaveNoViolations();
  });
});
