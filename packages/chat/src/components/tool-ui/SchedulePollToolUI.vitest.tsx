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
    expect(screen.getByRole('region', { name: 'Terminumfrage Vorstand' })).toBeInTheDocument();
    expect(screen.getByText('2 ja, 1 zur Not')).toBeInTheDocument();
    expect(screen.getByText('3 Antworten')).toBeInTheDocument();
    expect(screen.getByText('ab 18:00')).toBeInTheDocument();
    expect(screen.getByText('Ganztägig')).toBeInTheDocument();
    expect(screen.getByText(/Termin steht/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Öffnen' })).toHaveAttribute('href', LINK);
  });

  it('stops at eight dates and says how many are left', () => {
    const [date] = result.termine;
    show({
      ...result,
      antworten: 0,
      termine: Array.from({ length: 10 }, (_, i) => ({ ...date, termin: `Termin ${i}` })),
    });
    expect(screen.getAllByRole('listitem')).toHaveLength(8);
    expect(screen.getByText('und 2 weitere')).toBeInTheDocument();
    expect(screen.getByText('Noch keine Antworten')).toBeInTheDocument();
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
