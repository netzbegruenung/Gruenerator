/**
 * The three-way split of a claim: bank details to the device, address and phone
 * to the profile, the rest to the Abrechnung — and back again.
 */
import { emptyReisekostenState } from '@gruenerator/shared/reisekosten';
import { describe, expect, it } from 'vitest';

import { merge, split } from './useAbrechnungEditor';

import type { ReisekostenProfil, ReisekostenServerState } from '@gruenerator/contracts';

const PROFIL: ReisekostenProfil = {
  funktion: 'Delegierte',
  wahlBeschlussVom: '12.03.2026',
  strasse: 'Villestr.',
  hausnr: '6',
  plz: '53347',
  ort: 'Alfter',
  telefon: '0228 1',
};
const BANK = { iban: 'DE02120300000000202051', bic: 'BYLADEM1001' };

function server(funktion = ''): ReisekostenServerState {
  const leer = emptyReisekostenState();
  return { ...leer, stammdaten: { name: 'Kim', email: 'kim@example.org', funktion } };
}

describe('merge / split', () => {
  it('fills a new claim from the profile and the device', () => {
    const s = merge(server(), PROFIL, BANK).stammdaten;
    expect(s).toMatchObject({ funktion: 'Delegierte', strasse: 'Villestr.', ort: 'Alfter' });
    expect(s.iban).toBe(BANK.iban);
  });

  it('keeps the Funktion the claim has', () => {
    expect(merge(server('Gast'), PROFIL, BANK).stammdaten.funktion).toBe('Gast');
  });

  it('sends neither address nor bank details with the Abrechnung', () => {
    const full = merge(server(), PROFIL, BANK);
    full.stammdaten.ort = 'Bonn';
    const teile = split(full, PROFIL);
    expect(teile.server.stammdaten).toEqual({
      name: 'Kim',
      email: 'kim@example.org',
      funktion: 'Delegierte',
      wahlBeschlussVom: '12.03.2026',
    });
    expect(teile.profil.ort).toBe('Bonn');
    expect(teile.profil.funktion).toBe('Delegierte');
    expect(teile.bank).toEqual(BANK);
  });
});
