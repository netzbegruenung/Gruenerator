import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { lightTheme } from '../../theme';

import { ChatChartCard, patternShape, pieGeometry, seriesDash, sliceLabel } from './ChatChartCard';

import type { ChartData } from '@gruenerator/chat';

// WCAG 1.4.1: series and slices must differ by more than colour (#6439).

async function renderChart(data: ChartData) {
  await render(<ChatChartCard data={data} theme={lightTheme} />);
  const card = screen.getByLabelText(/^Diagramm/);
  await fireEvent(card, 'layout', { nativeEvent: { layout: { width: 340 } } });
  return card;
}

const rows = [
  { jahr: '2024', wind: 10, solar: 6, wasser: 3 },
  { jahr: '2025', wind: 14, solar: 9, wasser: 4 },
];

describe('ChatChartCard: zweites Merkmal neben der Farbe', () => {
  it('gibt den ersten vier Linien vier verschiedene Strichmuster', () => {
    const dashes = [0, 1, 2, 3].map((i) => seriesDash(i) ?? 'durchgezogen');
    expect(new Set(dashes).size).toBe(4);
  });

  it('füllt Balken ab der zweiten Reihe mit je einem anderen Muster', () => {
    expect(patternShape(0)).toBe(0);
    expect(new Set([1, 2, 3].map(patternShape)).size).toBe(3);
  });

  it('zeigt die Strichmuster der Linien auch in der Legende', async () => {
    await renderChart({
      type: 'line',
      title: '',
      xKey: 'jahr',
      yKeys: ['wind', 'solar'],
      data: rows,
    });
    expect(screen.getByTestId('legend-dash-1')).toBeTruthy();
  });

  it('zeigt das Muster der Balken auch in der Legende', async () => {
    await renderChart({
      type: 'bar',
      title: '',
      xKey: 'jahr',
      yKeys: ['wind', 'solar', 'wasser'],
      data: rows,
    });
    expect(screen.getByTestId('legend-fill-2')).toBeTruthy();
  });

  it('beschriftet jedes Kuchenstück mit Name und Anteil', async () => {
    await renderChart({
      type: 'pie',
      title: '',
      xKey: 'quelle',
      yKeys: ['anteil'],
      data: [
        { quelle: 'Wind', anteil: 3 },
        { quelle: 'Solar', anteil: 1 },
      ],
    });
    // react-native-svg carries SVG text in a TSpan's `content`, not as a text node.
    const tree = JSON.stringify(screen.toJSON());
    expect(tree).toContain('"content":"Wind 75 %"');
    expect(tree).toContain('"content":"Solar 25 %"');
  });

  it('kürzt lange Namen an den Kuchenstücken', () => {
    expect(sliceLabel('Erneuerbare Energien', 0.5)).toBe('Erneuerbare E… 50 %');
  });

  it('hält den Kuchen auf schmalen Karten sichtbar und lässt dort nur die Außenbeschriftung weg', () => {
    for (const width of [0, 60, 140, 180]) {
      const { outerR, withLabels } = pieGeometry(width);
      expect(outerR).toBeGreaterThan(0);
      expect(withLabels).toBe(false);
    }
    expect(pieGeometry(340).withLabels).toBe(true);
  });
});
