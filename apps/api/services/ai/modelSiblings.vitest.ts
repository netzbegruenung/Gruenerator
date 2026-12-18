import { beforeEach, describe, expect, it, vi } from 'vitest';

import { _resetModelHealthForTests, recordSlowVerdict } from './modelHealth.js';
import { pickHealthyTarget, resolveAlternative } from './modelSiblings.js';

const configured = new Set(['cortecs', 'mistral', 'melious']);

vi.mock('./providers.js', () => ({
  isProviderConfigured: (p: string) => configured.has(p),
}));

/** Ein ausdrückliches Verdikt = vermerkt. */
function markSlow(provider: string, model: string): void {
  recordSlowVerdict(provider, model, 'test');
}

const SPEED = 'gemma-4-31b:speed';

describe('modelSiblings', () => {
  beforeEach(() => {
    _resetModelHealthForTests();
    configured.clear();
    for (const p of ['cortecs', 'mistral', 'melious']) configured.add(p);
  });

  it('ohne Vermerk bleibt alles, wie es war', () => {
    expect(pickHealthyTarget('melious', 'gemma-4-31b:balanced')).toBeNull();
  });

  it('ein zäher :balanced geht an :speed — dieselben Gewichte, anderer Upstream', () => {
    markSlow('melious', 'gemma-4-31b:balanced');
    expect(pickHealthyTarget('melious', 'gemma-4-31b:balanced')).toEqual({
      provider: 'melious',
      model: SPEED,
    });
  });

  it('ist :speed selbst zäh, greift die Kette: zuerst Cortecs', () => {
    markSlow('melious', 'gemma-4-31b:balanced');
    markSlow('melious', SPEED);
    expect(pickHealthyTarget('melious', 'gemma-4-31b:balanced')).toEqual({
      provider: 'cortecs',
      model: 'gemma-4-31b-it',
    });
  });

  it('ist auch Cortecs zäh, bleibt Mistral', () => {
    markSlow('melious', 'gemma-4-31b:balanced');
    markSlow('melious', SPEED);
    markSlow('cortecs', 'gemma-4-31b-it');
    expect(pickHealthyTarget('melious', 'gemma-4-31b:balanced')).toEqual({
      provider: 'mistral',
      model: 'mistral-large-4',
    });
  });

  /**
   * „Panda" weicht nie auf ein beliebiges Kettenmodell aus: solange GreenPTs
   * DeepSeek-Standort ungeklärt ist (`GREENPT_DEEPSEEK_CLEARED`), ist sein
   * eigener Ausweich GLM-5.3 das Geschwister.
   */
  it('ein zäher DeepSeek-Primär geht an GLM-5.3, nicht an GreenPT', () => {
    configured.add('greenpt');
    markSlow('melious', 'deepseek-v4.1-flash');
    expect(pickHealthyTarget('melious', 'deepseek-v4.1-flash')).toEqual({
      provider: 'melious',
      model: 'glm-5.3',
    });
  });

  it('ein nicht konfigurierter Anbieter wird übersprungen', () => {
    configured.delete('cortecs');
    markSlow('melious', 'gemma-4-31b:balanced');
    markSlow('melious', SPEED);
    expect(pickHealthyTarget('melious', 'gemma-4-31b:balanced')).toEqual({
      provider: 'mistral',
      model: 'mistral-large-4',
    });
  });

  it('ist alles zäh, bleibt es beim Primär — langsam schlägt gar nicht', () => {
    markSlow('melious', 'gemma-4-31b:balanced');
    markSlow('melious', SPEED);
    markSlow('cortecs', 'gemma-4-31b-it');
    markSlow('mistral', 'mistral-large-4');
    expect(pickHealthyTarget('melious', 'gemma-4-31b:balanced')).toBeNull();
  });

  it('für ein Modell ohne Geschwister liefert die Kette den nächsten Anbieter', () => {
    markSlow('greenpt', 'gemma4');
    // Erstes Glied von GENERIC_FALLBACK = der Gemma-Primär, seit 28.10.2026 Melious.
    expect(resolveAlternative('greenpt', 'gemma4')).toEqual({
      provider: 'melious',
      model: 'gemma-4-31b:balanced',
    });
  });

  /**
   * Der Ausweichfall, der am 19.08.2026 auf ein Verbots-Modell zeigte.
   *
   * Damals war es `litellm/verdigado-pro` = `gpt-oss:120b-ctx128k`, das erste
   * Glied der Kette; bis 12/2026 konnte es über `MELIOUS_DEFAULT_MODEL` wieder
   * hereinkommen, weil die Kette nur Anbieter nannte und deren Standard nahm.
   * Seit jede Stufe ihr Modell nennt, kann das nicht mehr passieren — das Veto
   * bleibt für Slot-Regeln, die eine Ebene höher fallen.
   */
  describe('Veto des Aufrufers gegen ein Ausweichziel', () => {
    it('überspringt ein abgelehntes Ziel und nimmt das nächste erlaubte', () => {
      markSlow('cortecs', 'gemma-4-31b-it');
      const notMelious = (t: { provider: string }): boolean => t.provider !== 'melious';
      expect(resolveAlternative('cortecs', 'gemma-4-31b-it', notMelious)).toEqual({
        provider: 'mistral',
        model: 'mistral-large-4',
      });
    });

    it('bleibt beim Primär, wenn jedes Ausweichziel verboten ist', () => {
      markSlow('cortecs', 'gemma-4-31b-it');
      expect(pickHealthyTarget('cortecs', 'gemma-4-31b-it', () => false)).toBeNull();
    });
  });

  it('nimmt für den Ausweich nie einen Anbieter-Standard, sondern das benannte Modell', () => {
    configured.clear();
    configured.add('cortecs');
    configured.add('melious');
    markSlow('cortecs', 'gemma-4-31b-it');
    markSlow('melious', 'gemma-4-31b:balanced');
    // Früher: melious/<MELIOUS_DEFAULT_MODEL>. Jetzt ist melious/:balanced zäh,
    // Cortecs der eigene Anbieter, Mistral nicht konfiguriert — also nichts.
    expect(pickHealthyTarget('cortecs', 'gemma-4-31b-it')).toBeNull();
  });
});
