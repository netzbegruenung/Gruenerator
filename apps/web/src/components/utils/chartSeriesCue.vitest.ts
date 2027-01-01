import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { seriesDash } from '../../../../../packages/ui/src/components/chart';

const root = resolve(__dirname, '../../../../..');

// WCAG 1.4.1: the lines of a multi-series chart must differ by more than colour.
describe('Linien-Diagramm: Serien unterscheiden sich nicht nur durch die Farbe', () => {
  it('die ersten vier Serien haben vier verschiedene Strichmuster', () => {
    const dashes = [0, 1, 2, 3].map((i) => seriesDash(i) ?? 'durchgezogen');
    expect(new Set(dashes).size).toBe(4);
  });

  it('ChatChart reicht das Muster an jede Linie weiter', () => {
    const src = readFileSync(resolve(root, 'packages/ui/src/components/ChatChart.tsx'), 'utf8');
    expect(src).toMatch(/strokeDasharray=\{seriesDash\(/);
  });
});
