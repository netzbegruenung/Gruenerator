/**
 * Version 2 of the device store keeps only bank details; an address stored by
 * version 1 is parked for its one move to the server profile, never dropped.
 */
import { describe, expect, it } from 'vitest';

import { MUSTER_BIC, MUSTER_IBAN, migratePrivat } from './privatStore';

describe('migratePrivat', () => {
  it('keeps the bank details and parks a stored address', () => {
    const v2 = migratePrivat(
      {
        daten: {
          strasse: 'Villestr.',
          hausnr: '6',
          plz: '53347',
          ort: 'Alfter',
          telefon: '',
          iban: 'DE02120300000000202051',
          bic: 'BYLADEM1001',
        },
      },
      1
    );
    expect(v2.daten).toEqual({ iban: 'DE02120300000000202051', bic: 'BYLADEM1001' });
    expect(v2.altAnschrift).toEqual({
      strasse: 'Villestr.',
      hausnr: '6',
      plz: '53347',
      ort: 'Alfter',
      telefon: '',
    });
  });

  it('parks nothing when no address was stored', () => {
    const v2 = migratePrivat({ daten: { strasse: '', iban: MUSTER_IBAN, bic: MUSTER_BIC } }, 1);
    expect(v2.altAnschrift).toBeNull();
    expect(v2.daten.iban).toBe(MUSTER_IBAN);
  });
});
