import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SchedulePollToolUI } from './SchedulePollToolUI';

const LINK = `https://gruenerator.eu/termine/${'a'.repeat(32)}`;
const result = {
  ok: true,
  titel: 'Vorstand',
  link: LINK,
  status: 'offen',
  termine: [
    {
      termin: 'So, 10. Januar, 18:00 Uhr',
      tag: '2027-01-10',
      von: '18:00',
      ja: 2,
      zur_not: 1,
      nein: 0,
    },
    { termin: 'Di, 12. Januar', tag: '2027-01-12', ja: 0, zur_not: 0, nein: 0, festgelegt: true },
  ],
  antworten: 3,
};
const show = (value: unknown) =>
  render(<SchedulePollToolUI toolName="terminumfrage_anlegen" args={{}} result={value} />);

describe('SchedulePollToolUI', () => {
  it('shows the dates with their numbers and the link', () => {
    show(result);
    expect(
      screen.getByRole('region', { name: `${SCHEDULE_POLL_COPY.name} Vorstand` })
    ).toBeInTheDocument();
    expect(screen.getByText('2 ja, 1 zur Not')).toBeInTheDocument();
    expect(screen.getByText('3 Antworten')).toBeInTheDocument();
    expect(screen.getByText('ab 18:00')).toBeInTheDocument();
    expect(screen.getByText('Ganztägig')).toBeInTheDocument();
    expect(screen.getByText(/Termin steht/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Öffnen' })).toHaveAttribute('href', LINK);
  });

  it('puts the times of a day into one tile and names the whole span', () => {
    const [date] = result.termine;
    show({
      ...result,
      antworten: 0,
      termine: Array.from({ length: 28 }, (_, i) => ({
        ...date,
        termin: `Termin ${i}`,
        tag: `2031-01-${11 + Math.floor(i / 2)}`,
        von: i % 2 ? '20:00' : '18:00',
      })),
    });
    expect(screen.getByText('28 Termine, 11.–24. Januar 2031')).toBeInTheDocument();
    const tiles = screen.getAllByRole('listitem');
    expect(tiles).toHaveLength(14);
    expect(tiles[0]).toHaveTextContent(/ab 18:00.*ab 20:00/);
    expect(screen.queryByText(/weitere/)).not.toBeInTheDocument();
    expect(screen.getByText('Noch keine Antworten')).toBeInTheDocument();
  });

  it('stops after two weeks and says how many days are left', () => {
    const [date] = result.termine;
    show({
      ...result,
      termine: Array.from({ length: 16 }, (_, i) => ({ ...date, tag: `2031-01-${11 + i}` })),
    });
    expect(screen.getAllByRole('listitem')).toHaveLength(14);
    expect(screen.getByText('und 2 weitere Tage')).toBeInTheDocument();
    expect(screen.getByText('16 Termine, 11.–26. Januar 2031')).toBeInTheDocument();
  });

  it.each([
    ['an error', { error: 'Diese Terminumfrage gibt es nicht (mehr).' }],
    ['a link that is no web address', { ...result, link: 'javascript:alert(1)' }],
  ])('draws no card for %s', (_, value) => {
    show(value);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
