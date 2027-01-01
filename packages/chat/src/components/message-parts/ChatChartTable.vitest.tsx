import { ChatChart } from '@gruenerator/ui/chat-chart';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

import { axe } from '../../test-utils';

// recharts misst seinen Container; jsdom kennt keinen ResizeObserver.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const CHART = {
  type: 'bar' as const,
  title: 'Sitze im Landtag',
  data: [
    { partei: 'Grüne', sitze: 1250, vorher: 900 },
    { partei: 'SPD', sitze: 30, vorher: 41 },
  ],
  xKey: 'partei',
  yKeys: ['sitze', 'vorher'],
  colors: ['#005437', '#8abd24'],
};

describe('Diagramme in Chat-Antworten (#6269)', () => {
  it('bieten ihre Werte als Tabelle an', async () => {
    const { container } = render(<ChatChart data={CHART} />);
    await userEvent.click(screen.getByText('Daten als Tabelle'));

    const table = screen.getByRole('table', { name: 'Sitze im Landtag' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent)
    ).toEqual(['partei', 'sitze', 'vorher']);
    expect(within(table).getByRole('rowheader', { name: 'Grüne' })).toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: '1.250' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
