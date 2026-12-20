/**
 * Tests für die DE-Bildkosten-Regel (Plan
 * docs/superpowers/plans/2026-12-15-de-modellkosten.md).
 *
 * Die reinen Funktionen ohne DB: Länderzuordnung aus den verknüpften
 * Anmeldeanbietern, Instanz-Ausnahme BGSt, Kontext.
 */
import { describe, expect, it } from 'vitest';

import {
  currentRestrictImageCost,
  modelCostPolicyFor,
  resolveAccountCountry,
  runWithModelCostPolicy,
} from './modelCostPolicy.js';

describe('resolveAccountCountry', () => {
  it('Grünes Netz allein ist DE', () => {
    expect(resolveAccountCountry(['keycloak-gruenes-netz'], null)).toBe('DE');
  });

  it('Grüne Österreich allein ist AT', () => {
    expect(resolveAccountCountry(['keycloak-gruene-at'], null)).toBe('AT');
  });

  it('bei beiden Verknüpfungen gewinnt AT', () => {
    expect(resolveAccountCountry(['keycloak-gruenes-netz', 'keycloak-gruene-at'], null)).toBe('AT');
    expect(resolveAccountCountry(['keycloak-gruene-at', 'keycloak-gruenes-netz'], 'de-DE')).toBe(
      'AT'
    );
  });

  it('ohne Anbietersignal ist das Profilland der Ersatz', () => {
    expect(resolveAccountCountry(['keycloak-gruenerator'], 'de-DE')).toBe('DE');
    expect(resolveAccountCountry(['keycloak-gruenerator'], 'de-AT')).toBe('AT');
    expect(resolveAccountCountry([], 'de-DE')).toBe('DE');
  });

  it('ohne Anbieter- und Profilsignal ist das Land unknown', () => {
    expect(resolveAccountCountry(['keycloak-gruenerator'], null)).toBe('unknown');
    expect(resolveAccountCountry([], null)).toBe('unknown');
    expect(resolveAccountCountry([], 'fr-FR')).toBe('unknown');
  });
});

describe('modelCostPolicyFor', () => {
  it('DE auf production ist beschränkt, AT und unknown nicht', () => {
    expect(modelCostPolicyFor({ instanceId: 'production', country: 'DE' }).restrictImageCost).toBe(
      true
    );
    expect(modelCostPolicyFor({ instanceId: 'production', country: 'AT' }).restrictImageCost).toBe(
      false
    );
    expect(
      modelCostPolicyFor({ instanceId: 'production', country: 'unknown' }).restrictImageCost
    ).toBe(false);
  });

  it('die BGSt ist vor jeder Länderprüfung ausgenommen — auch mit DE', () => {
    expect(modelCostPolicyFor({ instanceId: 'bgst', country: 'DE' }).restrictImageCost).toBe(false);
    expect(modelCostPolicyFor({ instanceId: 'bgst', country: 'AT' }).restrictImageCost).toBe(false);
  });

  it('beta und local sind nicht ausgenommen', () => {
    expect(modelCostPolicyFor({ instanceId: 'beta', country: 'DE' }).restrictImageCost).toBe(true);
    expect(modelCostPolicyFor({ instanceId: 'local', country: 'DE' }).restrictImageCost).toBe(true);
  });
});

describe('currentRestrictImageCost', () => {
  it('ist im beschränkten DE-Kontext wahr, im AT-/BGSt-Kontext und ausserhalb falsch', () => {
    expect(currentRestrictImageCost()).toBe(false);
    runWithModelCostPolicy(
      modelCostPolicyFor({ instanceId: 'production', country: 'DE', userId: 'u1' }),
      () => expect(currentRestrictImageCost()).toBe(true)
    );
    runWithModelCostPolicy(
      modelCostPolicyFor({ instanceId: 'bgst', country: 'DE', userId: 'u2' }),
      () => expect(currentRestrictImageCost()).toBe(false)
    );
  });
});
