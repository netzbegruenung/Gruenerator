import { type ConventionSpeechPublic, type ConventionStatsPublic } from '@gruenerator/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { axe } from '../../../test-utils';

import { type ParteitagFilters } from './aggregate';
import { ParteitagStats } from './ParteitagStats';

const stats = {
  gesamt: { n: 2, topWoerter: [], anrede: [] },
  liste: { bloecke: [] },
  vergleichRaum: [
    {
      art: 'messwert',
      kategorie: 'Wahlergebnis',
      a: 91.9,
      na: 10,
      b: 93.3,
      nb: 12,
      p: 0.4,
      q: 0.6,
    },
    { art: 'anrede', kategorie: 'Liebe Grüne', a: 4, na: 10, b: 1, nb: 12, p: 0.012, q: 0.29 },
    { art: 'messwert', kategorie: 'Dauer', a: 1, na: 10, b: 2, nb: 12, p: 0.001, q: 0.01 },
  ],
  signaturRaum: { kreis: [['Heimat', 5, 2, 3]] },
  methodik: [
    { titel: 'Datenbasis', text: 'Alle Reden des Parteitags.' },
    { titel: 'Wahlergebnisse', text: 'Prozente aus dem Protokoll.' },
  ],
  grenzen: 'Kleine Gruppen.',
} as unknown as ConventionStatsPublic;

function speech(id: string, topic: string): ConventionSpeechPublic {
  return {
    id,
    slug: id,
    key: id,
    day: '2026-11-14',
    dayLabel: 'Samstag',
    listPlace: 1,
    seatType: 'offen',
    firstName: 'A',
    lastName: 'B',
    kv: 'KV',
    area: 'kreis',
    contested: false,
    elected: true,
    electedPlace: null,
    resultPercent: 90,
    deliveredBy: null,
    topic,
    durationS: 100,
    wordCount: 100,
    analysis: {
      anrede: 'Liebe Freund*innen',
      schluss: [],
      nennungen: {},
      signatur: '',
      wpm: null,
      woerter: 100,
      vorgetragen: false,
    },
    reelUrl: '',
    posterUrl: '',
    posterSmallUrl: null,
    previewUrl: null,
  } as ConventionSpeechPublic;
}

const none: ParteitagFilters = {
  area: null,
  seatType: null,
  topic: null,
  day: null,
  kreis: null,
};
const speeches = [speech('1', 'Klima'), speech('2', 'Verkehr')];

describe('ParteitagStats controls', () => {
  it('shows the area legend', () => {
    render(<ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={vi.fn()} />);
    const legend = screen.getByRole('list', { name: 'Legende Herkunft' });
    expect(legend).toHaveTextContent('kreisfreie Stadt');
    expect(legend).toHaveTextContent('Kreis');
    expect(legend).toHaveTextContent('ohne KV');
  });

  it('platz and tag chips set filters', async () => {
    const onFilter = vi.fn();
    render(<ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={onFilter} />);
    await userEvent.click(screen.getByRole('button', { name: 'Frauenplatz' }));
    expect(onFilter).toHaveBeenCalledWith({ seatType: 'frauenplatz' });
    await userEvent.click(screen.getByRole('button', { name: 'Samstag' }));
    expect(onFilter).toHaveBeenCalledWith({ day: '2026-11-14' });
  });

  it('hides the NRW map when no KV maps to a district', () => {
    render(<ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={vi.fn()} />);
    expect(screen.queryByText('Reden nach Kreis')).not.toBeInTheDocument();
  });
});

describe('ParteitagStats', () => {
  it('click on topic bar sets topic filter', async () => {
    const onFilter = vi.fn();
    render(<ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={onFilter} />);
    await userEvent.click(screen.getByRole('button', { name: /Klima/ }));
    expect(onFilter).toHaveBeenCalledWith({ topic: 'Klima' });
  });

  it('group comparison hidden when filtered', async () => {
    const onFilter = vi.fn();
    const { rerender } = render(
      <ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={onFilter} />
    );
    expect(screen.getByText(/Vergleich kreisfreie Stadt und Kreis/)).toBeInTheDocument();
    expect(screen.getByText('Heimat', { exact: false })).toBeInTheDocument();
    rerender(
      <ParteitagStats
        stats={stats}
        speeches={speeches}
        filters={{ ...none, topic: 'Klima' }}
        onFilter={onFilter}
      />
    );
    expect(screen.queryByText(/Vergleich kreisfreie Stadt und Kreis/)).not.toBeInTheDocument();
    expect(screen.queryByText('Heimat', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByText('Gilt für alle Reden, nicht für die Auswahl')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
    expect(onFilter).toHaveBeenCalledWith(none);
  });

  it('marks Hinweis vs belastbar', () => {
    render(<ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={vi.fn()} />);
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('nach Korrektur nicht mehr');
    expect(rows[1]).toHaveTextContent('0,012');
    expect(rows[1]).toHaveTextContent('0,29');
    expect(rows[2]).toHaveTextContent('Belastbarer Unterschied');
  });

  it('shows no results or outcome filters', () => {
    render(<ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'gewählt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'unterlegen' })).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Wahlergebnis/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Dauer').length).toBeGreaterThan(0);
  });

  it('renders methodik from stats', () => {
    render(<ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={vi.fn()} />);
    expect(screen.getByText('Datenbasis')).toBeInTheDocument();
    expect(screen.getByText('Alle Reden des Parteitags.')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = render(
      <ParteitagStats stats={stats} speeches={speeches} filters={none} onFilter={vi.fn()} />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
