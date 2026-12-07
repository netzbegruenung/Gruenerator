import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MarkdownContent } from '../components/MarkdownContent';
import { axe } from '../test-utils';

import { MarkdownTable, MarkdownTableHeaderCell } from './markdownTable';
import { streamdownComponents } from './streamdownComponents';

const TABLE = `| Partei | Sitze |
| --- | --- |
| Grüne | 85 |
| SPD | 120 |`;

describe('Tabellen in Chat-Antworten (#6269)', () => {
  it('beschriften ihre Spalten mit echten Kopfzellen', () => {
    render(<MarkdownContent content={TABLE} />);
    const headers = screen.getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent)).toEqual(['Partei', 'Sitze']);
    for (const h of headers) expect(h).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('cell', { name: '85' })).toBeInTheDocument();
  });

  it('lassen sich als benannter Bereich per Tastatur erreichen und scrollen', async () => {
    const { container } = render(<MarkdownContent content={TABLE} />);
    const region = screen.getByRole('region', { name: 'Tabelle' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(screen.getByRole('table'));
    expect(await axe(container)).toHaveNoViolations();
  });

  // Der Streaming-Weg rendert Tabellen über eine eigene Komponentenliste.
  it('gelten auch auf dem Streaming-Weg', () => {
    expect(streamdownComponents.table).toBe(MarkdownTable);
    expect(streamdownComponents.th).toBe(MarkdownTableHeaderCell);
  });
});
