/**
 * Tests für die DE-Modellkosten-Regel (Plan
 * docs/superpowers/plans/2026-12-15-de-modellkosten.md).
 *
 * Die reinen Funktionen ohne DB/ALS: Länderzuordnung aus den verknüpften
 * Anmeldeanbietern, Instanz-Ausnahme BGSt, Large-4-Erkennung, Guard.
 */
import { describe, expect, it } from 'vitest';

import {
  assertModelTargetAllowed,
  currentRestrictLarge4,
  filterLarge4Stages,
  isLarge4Target,
  large4Allowed,
  markUltraExplicit,
  ModelCostPolicyError,
  modelCostPolicyFor,
  providerAllowedInChain,
  resolveAccountCountry,
  runWithModelCostPolicy,
  takeBlockedLarge4Count,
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

describe('isLarge4Target', () => {
  it('erkennt Mistral Large 4', () => {
    expect(isLarge4Target('mistral', 'mistral-large-4')).toBe(true);
    expect(isLarge4Target('mistral', 'mistral-large-latest')).toBe(true);
  });

  it('erkennt andere Mistral-Modelle und andere Anbieter nicht', () => {
    expect(isLarge4Target('mistral', 'mistral-medium-3.5-128b')).toBe(false);
    expect(isLarge4Target('melious', 'mistral-large-4')).toBe(false);
    expect(isLarge4Target('mistral', null)).toBe(false);
    expect(isLarge4Target('melious', 'gemma-4-31b:balanced')).toBe(false);
  });
});

describe('modelCostPolicyFor', () => {
  it('DE auf production ist beschränkt, AT und unknown nicht', () => {
    expect(modelCostPolicyFor({ instanceId: 'production', country: 'DE' }).restrictLarge4).toBe(
      true
    );
    expect(modelCostPolicyFor({ instanceId: 'production', country: 'AT' }).restrictLarge4).toBe(
      false
    );
    expect(
      modelCostPolicyFor({ instanceId: 'production', country: 'unknown' }).restrictLarge4
    ).toBe(false);
  });

  it('die BGSt ist vor jeder Länderprüfung ausgenommen — auch mit DE', () => {
    expect(modelCostPolicyFor({ instanceId: 'bgst', country: 'DE' }).restrictLarge4).toBe(false);
    expect(modelCostPolicyFor({ instanceId: 'bgst', country: 'AT' }).restrictLarge4).toBe(false);
  });

  it('beta und local sind nicht ausgenommen', () => {
    expect(modelCostPolicyFor({ instanceId: 'beta', country: 'DE' }).restrictLarge4).toBe(true);
    expect(modelCostPolicyFor({ instanceId: 'local', country: 'DE' }).restrictLarge4).toBe(true);
  });
});

describe('large4Allowed', () => {
  const restricted = modelCostPolicyFor({ instanceId: 'production', country: 'DE' });

  it('nur ausdrückliches gruenerator-ultra mit Nutzerwahl gibt Large 4 frei', () => {
    expect(large4Allowed(restricted, 'gruenerator-ultra')).toBe(false);
    expect(large4Allowed({ ...restricted, ultraExplicit: true }, 'gruenerator-ultra')).toBe(true);
  });

  it('alle anderen ursprünglichen Wahlen nicht — auch Aliase und Verlauf', () => {
    expect(large4Allowed({ ...restricted, ultraExplicit: true }, 'mistral-medium-3.5')).toBe(false);
    expect(large4Allowed({ ...restricted, ultraExplicit: true }, 'auto')).toBe(false);
    expect(large4Allowed({ ...restricted, ultraExplicit: true }, undefined)).toBe(false);
  });

  it('unbeschränkte Kontexte bleiben unverändert', () => {
    const free = modelCostPolicyFor({ instanceId: 'production', country: 'AT' });
    expect(large4Allowed(free, 'gruenerator-ultra')).toBe(true);
    expect(large4Allowed(null, 'gruenerator-ultra')).toBe(true);
  });
});

describe('Pre-Send-Guard im ALS-Kontext', () => {
  const restricted = modelCostPolicyFor({ instanceId: 'production', country: 'DE', userId: 'u1' });

  it('wirft kontrolliert bei Large 4 ohne Ultra-Freigabe und zählt hoch', () => {
    takeBlockedLarge4Count();
    runWithModelCostPolicy(restricted, () => {
      expect(currentRestrictLarge4()).toBe(true);
      expect(() => assertModelTargetAllowed('mistral', 'mistral-large-4')).toThrow(
        ModelCostPolicyError
      );
      // Gemma-Ziele gehen durch
      assertModelTargetAllowed('melious', 'gemma-4-31b:balanced');
      assertModelTargetAllowed('mistral', 'mistral-medium-3.5-128b');
    });
    expect(takeBlockedLarge4Count()).toBe(1);
  });

  it('lässt Large 4 zu, wenn die Ultra-Wahl ausdrücklich bestätigt ist', () => {
    runWithModelCostPolicy({ ...restricted, ultraExplicit: true }, () => {
      assertModelTargetAllowed('mistral', 'mistral-large-4');
    });
  });

  it('markUltraExplicit schaltet die Freigabe im Kontext um', () => {
    runWithModelCostPolicy(restricted, () => {
      markUltraExplicit(true);
      assertModelTargetAllowed('mistral', 'mistral-large-4');
    });
  });

  it('ausserhalb eines Kontexts und im unbeschränkten Kontext wird nichts blockiert', () => {
    assertModelTargetAllowed('mistral', 'mistral-large-4');
    runWithModelCostPolicy(
      modelCostPolicyFor({ instanceId: 'bgst', country: 'DE', userId: 'u2' }),
      () => {
        assertModelTargetAllowed('mistral', 'mistral-large-4');
        expect(currentRestrictLarge4()).toBe(false);
      }
    );
  });
});

describe('Ketten-Filter', () => {
  const stages = [
    { provider: 'melious', model: 'gemma-4-31b:balanced' },
    { provider: 'mistral', model: 'mistral-large-4' },
  ] as const;

  it('filterLarge4Stages entfernt Large-4-Stufen nur im beschränkten Kontext', () => {
    const restricted = modelCostPolicyFor({ instanceId: 'production', country: 'DE' });
    runWithModelCostPolicy(restricted, () => {
      expect(filterLarge4Stages(stages)).toEqual([
        { provider: 'melious', model: 'gemma-4-31b:balanced' },
      ]);
      expect(providerAllowedInChain('mistral')).toBe(false);
      expect(providerAllowedInChain('melious')).toBe(true);
    });
    expect(filterLarge4Stages(stages)).toHaveLength(2);
    expect(providerAllowedInChain('mistral')).toBe(true);
  });
});
