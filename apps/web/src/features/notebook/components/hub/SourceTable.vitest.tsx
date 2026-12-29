import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PillTabs } from '../../../../components/common/PillTabs';
import { axe } from '../../../../test-utils';

import { SourceTable } from './SourceTable';

const rows = [
  {
    id: 'a',
    title: 'Antrag.pdf',
    created_at: '2026-09-01T10:00:00Z',
    status: 'completed',
    reindexable: true,
  },
  { id: 'b', title: 'Protokoll.docx', created_at: '2026-09-01T10:00:00Z', status: 'processing' },
  {
    id: 'c',
    title: 'Scan.pdf',
    created_at: '2026-09-01T10:00:00Z',
    status: 'failed',
    processing_error: 'Kein Text erkannt.',
  },
];

function setup() {
  const onRemove = vi.fn(async () => {});
  const onReindex = vi.fn(async () => {});
  const onPreview = vi.fn();
  const utils = render(
    <SourceTable
      rows={rows}
      onPreview={onPreview}
      actions={[]}
      onRemove={onRemove}
      onReindex={onReindex}
    />
  );
  return { ...utils, onRemove, onReindex, onPreview, user: userEvent.setup() };
}

describe('SourceTable', () => {
  it('liest sich als Tabelle mit Spaltenköpfen und je einer Zeile pro Quelle', () => {
    setup();
    const table = screen.getByRole('table', { name: 'Quellen' });
    expect(within(table).getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
    // Kopfzeile + drei Quellen
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByRole('checkbox', { name: 'Scan.pdf auswählen' })).toBeInTheDocument();
  });

  it('nennt an einer fertigen Quelle die Seiten, die nicht gelesen werden konnten', () => {
    render(
      <SourceTable
        rows={[
          { ...rows[0], page_count: 12, unread_pages: [3, 8, 9, 10] },
          { ...rows[1], page_count: 12, unread_pages: [1] },
        ]}
        onPreview={vi.fn()}
        actions={[]}
        onRemove={vi.fn(async () => {})}
      />
    );
    expect(screen.getByText('4 von 12 Seiten nicht lesbar (S. 3, 8–10)')).toBeInTheDocument();
    // Während des Neu-Indexierens gilt der alte Befund nicht mehr.
    expect(screen.getAllByText(/nicht lesbar/)).toHaveLength(1);
  });

  it('zeigt die Bulk-Leiste erst mit einer Auswahl und entfernt die ausgewählten Zeilen', async () => {
    const { user, onRemove } = setup();
    expect(screen.queryByText(/ausgewählt/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Antrag.pdf auswählen' }));
    await user.click(screen.getByRole('checkbox', { name: 'Scan.pdf auswählen' }));
    expect(screen.getByText('2 ausgewählt')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Entfernen' }));
    expect(onRemove).toHaveBeenCalledWith(['a', 'c']);
    expect(screen.queryByText(/ausgewählt/)).not.toBeInTheDocument();
  });

  it('indexiert nur die Zeilen neu, deren Original erreichbar ist', async () => {
    const { user, onReindex } = setup();

    await user.click(screen.getByRole('checkbox', { name: 'Alle auswählen' }));
    await user.click(screen.getByRole('button', { name: 'Neu indexieren' }));

    expect(onReindex).toHaveBeenCalledWith(['a']);
  });

  it('zeigt den Grund eines Fehlschlags an der Zeile', () => {
    setup();
    expect(screen.getAllByText('Kein Text erkannt.').length).toBeGreaterThan(0);
  });

  it('öffnet die Vorschau über den Namen', async () => {
    const { user, onPreview } = setup();
    await user.click(screen.getByRole('button', { name: 'Protokoll.docx' }));
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  });

  it('hat keine axe-Verstöße', async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('PillTabs', () => {
  it('markiert den aktiven Reiter und meldet den Wechsel', async () => {
    const onSelect = vi.fn();
    const { container } = render(
      <PillTabs
        ariaLabel="Quellen"
        active="upload"
        onSelect={onSelect}
        tabs={[
          { key: 'upload', label: 'Upload' },
          { key: 'wolke', label: 'Wolke' },
        ]}
      />
    );
    const tablist = screen.getByRole('tablist', { name: 'Quellen' });
    expect(within(tablist).getByRole('tab', { name: 'Upload' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await userEvent.setup().click(within(tablist).getByRole('tab', { name: 'Wolke' }));
    expect(onSelect).toHaveBeenCalledWith('wolke');
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('SourceTable — Priorität', () => {
  const prioRows = [
    {
      id: 'h',
      title: 'Wahlprogramm.pdf',
      created_at: '2026-09-01T10:00:00Z',
      status: 'completed',
      priority: 'high' as const,
    },
    { id: 'n', title: 'Notiz.pdf', created_at: '2026-09-01T10:00:00Z', status: 'completed' },
  ];
  function setupPrio() {
    const onSetPriority = vi.fn();
    const utils = render(
      <SourceTable
        rows={prioRows}
        onPreview={vi.fn()}
        actions={[]}
        onRemove={vi.fn(async () => {})}
        onSetPriority={onSetPriority}
      />
    );
    return { ...utils, onSetPriority, user: userEvent.setup() };
  }

  it('shows Maßgeblich badge for high', () => {
    setupPrio();
    const row = screen
      .getByRole('checkbox', { name: 'Wahlprogramm.pdf auswählen' })
      .closest('[role="row"]')!;
    expect(within(row as HTMLElement).getByText('Maßgeblich')).toBeInTheDocument();
  });

  it('shows no badge for normal', () => {
    setupPrio();
    const row = screen
      .getByRole('checkbox', { name: 'Notiz.pdf auswählen' })
      .closest('[role="row"]')!;
    expect(within(row as HTMLElement).queryByText('Maßgeblich')).not.toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText('Nachrangig')).not.toBeInTheDocument();
  });

  it('priority submenu checks the current level and calls onSetPriority', async () => {
    const { user, onSetPriority } = setupPrio();
    await user.click(screen.getByRole('button', { name: 'Aktionen für Wahlprogramm.pdf' }));
    await user.click(screen.getByRole('menuitem', { name: /Priorität/ }));
    expect(await screen.findByRole('menuitemradio', { name: 'Hoch' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('menuitemradio', { name: 'Normal' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    // Radix schließt das Untermenü in jsdom bei der Zeigerbewegung — Tastatur ist der stabile Weg.
    screen.getByRole('menuitemradio', { name: 'Niedrig' }).focus();
    await user.keyboard('{Enter}');
    expect(onSetPriority).toHaveBeenCalledWith(expect.objectContaining({ id: 'h' }), 'low');
  });

  it('hides the priority entry without onSetPriority', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Aktionen für Antrag.pdf' }));
    expect(screen.queryByRole('menuitem', { name: /Priorität/ })).not.toBeInTheDocument();
  });

  it('axe: no violations with badge and open submenu', async () => {
    const { user } = setupPrio();
    await user.click(screen.getByRole('button', { name: 'Aktionen für Wahlprogramm.pdf' }));
    await user.click(screen.getByRole('menuitem', { name: /Priorität/ }));
    await screen.findByRole('menuitemradio', { name: 'Hoch' });
    // `region` meldet nur, dass das Radix-Portal im Test außerhalb jeder Landmarke hängt.
    expect(
      await axe(document.body, { rules: { region: { enabled: false } } })
    ).toHaveNoViolations();
  });
});
