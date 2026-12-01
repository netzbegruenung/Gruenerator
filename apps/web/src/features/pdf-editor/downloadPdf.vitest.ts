import { describe, expect, it } from 'vitest';

import { exportWarningMessages } from './downloadPdf';

describe('exportWarningMessages', () => {
  it('uses the singular for one item', () => {
    expect(
      exportWarningMessages({ skippedUnconfirmed: 1, skippedFields: 1, droppedChars: 1 })
    ).toEqual([
      '1 Feld ist nicht im PDF, weil seine Position noch nicht geprüft ist.',
      '1 Wert konnte nicht ins PDF übernommen werden.',
      '1 Zeichen kann die Schrift nicht darstellen; es fehlt im PDF.',
    ]);
  });

  it('uses the plural for several', () => {
    expect(
      exportWarningMessages({ skippedUnconfirmed: 2, skippedFields: 3, droppedChars: 4 })
    ).toEqual([
      '2 Felder sind nicht im PDF, weil ihre Position noch nicht geprüft ist.',
      '3 Werte konnten nicht ins PDF übernommen werden.',
      '4 Zeichen kann die Schrift nicht darstellen; sie fehlen im PDF.',
    ]);
  });

  it('says nothing when nothing was skipped', () => {
    expect(
      exportWarningMessages({ skippedUnconfirmed: 0, skippedFields: 0, droppedChars: 0 })
    ).toEqual([]);
  });
});
