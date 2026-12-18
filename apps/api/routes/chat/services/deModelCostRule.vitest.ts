/**
 * DE-Modellkosten-Regel in der Chat-Modellwahl (Plan
 * docs/superpowers/plans/2026-12-15-de-modellkosten.md).
 *
 * Abnahme aus dem Plan: Für DE ausserhalb der BGSt müssen auto, präzise
 * Agenten, Berechnungen, alte Aliase, gesperrtes Panda, Notebook-Tiefe Ultra,
 * Hintergrundjobs und erzwungene Gemma-Ausfälle jeweils NULL Large-4-Aufrufe
 * ergeben; die bewusste Ultra-Wahl darf Large 4 verwenden, die folgende
 * Standardnachricht muss Gemma nehmen.
 */
import { describe, expect, it, vi } from 'vitest';

// Profil-Lookup für getImageModelForUser: kein gespeicherter Bild-Default.
vi.mock('../../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => ({ user_defaults: {} }) }),
}));

import { resolveAutoSelection } from '../agents/autoPolicy.js';
import {
  ModelCostPolicyError,
  modelCostPolicyFor,
  runWithModelCostPolicy,
  type ModelCostPolicy,
} from '../../../services/ai/modelCostPolicy.js';
import { laneFallback, laneTarget } from '../../../services/ai/lanes.js';
import { intermediateLane } from '../../../services/ai/intermediateLanes.js';
import { resolveAlternative } from '../../../services/ai/modelSiblings.js';
import { getModel } from '../../../services/ai/providers.js';
import { getImageModelForUser } from '../../../services/user/imageModelPreference.js';
import { resolveImageEditModel } from '../../../services/flux/referenceImages.js';
import { sceneModel } from '../../../services/sharepicCreator/sceneBackground.js';

import { resolveModel } from './responseStreamingService.js';

const dePolicy = (ultraExplicit = false): ModelCostPolicy =>
  modelCostPolicyFor({ instanceId: 'production', country: 'DE', ultraExplicit, userId: 'u-de' });
const atPolicy = (): ModelCostPolicy =>
  modelCostPolicyFor({ instanceId: 'production', country: 'AT', userId: 'u-at' });
const bgstPolicy = (): ModelCostPolicy =>
  modelCostPolicyFor({ instanceId: 'bgst', country: 'DE', userId: 'u-bgst' });

const agentConfig = { provider: 'mistral', model: 'auto' };

describe('resolveAutoSelection mit allowLarge4=false (DE)', () => {
  it('compute, Material-Arbeit, taskShape und precise-Hint laufen auf Gemma statt Medium/Large 4', () => {
    expect(resolveAutoSelection({ intent: 'compute', allowLarge4: false }).modelId).toBe(
      'gruenerator-medium'
    );
    expect(
      resolveAutoSelection({ intent: 'direct', materialChars: 10_000, allowLarge4: false }).modelId
    ).toBe('gruenerator-medium');
    expect(
      resolveAutoSelection({ intent: 'direct', taskShape: 'code', allowLarge4: false }).modelId
    ).toBe('gruenerator-medium');
    // ohne Beschränkung bleibt die präzise Lane Medium (Large 4)
    expect(resolveAutoSelection({ intent: 'compute' }).modelId).toBe('mistral-medium-3.5');
    expect(resolveAutoSelection({ intent: 'direct', materialChars: 10_000 }).modelId).toBe(
      'mistral-medium-3.5'
    );
  });
});

describe('resolveModel im DE-Kontext', () => {
  it('auto landet auf Gemma, nie auf Large 4', async () => {
    await runWithModelCostPolicy(dePolicy(), async () => {
      const r = await resolveModel(agentConfig, 'auto', 'req-1', {
        intent: 'web',
        complexity: 'complex',
      });
      expect(r.modelName).not.toMatch(/mistral-large/);
      expect(r.provider).not.toBe('mistral');
    });
  });

  it('alte Aliase (mistral-medium-3.5) lösen für DE auf Gemma auf, nicht auf Large 4', async () => {
    await runWithModelCostPolicy(dePolicy(), async () => {
      const r = await resolveModel(agentConfig, 'mistral-medium-3.5', 'req-2');
      expect(r.modelName).not.toMatch(/mistral-large/);
      expect(r.modelId).toBe('gruenerator-medium');
    });
  });

  it('Ultra ohne ausdrückliche Nutzerwahl wird für DE auf Gemma herabgestuft', async () => {
    await runWithModelCostPolicy(dePolicy(false), async () => {
      const r = await resolveModel(agentConfig, 'gruenerator-ultra', 'req-3');
      expect(r.modelName).not.toMatch(/mistral-large/);
    });
  });

  // Seit 18.12.2026 ist Ultra Mistral 5 Flash: die Wahl braucht keine
  // Large-4-Freigabe mehr und wird auch ohne sie nicht umgeleitet.
  it('Ultra antwortet auf Mistral 5 Flash, mit und ohne ausdrückliche Nutzerwahl', async () => {
    for (const explicit of [true, false]) {
      await runWithModelCostPolicy(dePolicy(explicit), async () => {
        const r = await resolveModel(agentConfig, 'gruenerator-ultra', 'req-4');
        expect(r.modelName).toBe('mistral-5-flash');
        expect(r.provider).toBe('mistral');
      });
    }
  });

  it('Klein und Mittel bleiben Gemma-Lanes', async () => {
    await runWithModelCostPolicy(dePolicy(), async () => {
      const small = await resolveModel(agentConfig, 'gruenerator-small', 'req-5');
      const medium = await resolveModel(agentConfig, 'gruenerator-medium', 'req-6');
      expect(small.modelName).not.toMatch(/mistral-large/);
      expect(medium.modelName).not.toMatch(/mistral-large/);
    });
  });

  it('AT und BGSt behalten Large 4 für die alte Kennung', async () => {
    await runWithModelCostPolicy(atPolicy(), async () => {
      const r = await resolveModel(agentConfig, 'mistral-medium-3.5', 'req-7');
      expect(r.modelName).toBe('mistral-large-4');
    });
    await runWithModelCostPolicy(bgstPolicy(), async () => {
      const r = await resolveModel(agentConfig, 'mistral-medium-3.5', 'req-8');
      expect(r.modelName).toBe('mistral-large-4');
    });
  });
});

describe('intermediateLanes + Sibling-Kette im DE-Kontext', () => {
  it('compute-Primär und heavy-Fallback (Large 4) werden auf Gemma umgebogen', () => {
    runWithModelCostPolicy(dePolicy(), () => {
      const compute = intermediateLane('compute');
      expect(compute.provider).not.toBe('mistral');
      expect(compute.model).not.toMatch(/mistral-large/);
      for (const f of compute.fallback) expect(f.model).not.toMatch(/mistral-large/);
      const heavy = intermediateLane('heavy');
      for (const f of heavy.fallback) expect(f.model).not.toMatch(/mistral-large/);
    });
    // unbeschränkt bleibt compute auf Large 4
    expect(intermediateLane('compute').model).toBe('mistral-large-4');
  });

  it('mistral fällt als Ausweichziel im beschränkten Kontext aus der Kette', () => {
    runWithModelCostPolicy(dePolicy(), () => {
      expect(laneFallback('sharepic_headline').some((s) => s.provider === 'mistral')).toBe(false);
      expect(laneFallback('antrag').some((s) => s.provider === 'mistral')).toBe(false);
      // ein zäh vermerktes Gemma-Ziel landet nicht auf mistral/large-4
      const alt = resolveAlternative('melious', 'gemma-4-31b:balanced');
      expect(alt).toBeNull();
    });
    // unbeschränkt bleibt mistral in der Kette (bei einer Gemma-Lane als letzter Halt)
    expect(laneFallback('antrag').some((s) => s.provider === 'mistral')).toBe(true);
  });
});

describe('Pre-Send-Guard bei Provider-Default (getModel ohne Modell-ID)', () => {
  it('getModel("mistral") löst den Default mistral-large-4 auf und wird im DE-Kontext blockiert', () => {
    runWithModelCostPolicy(dePolicy(), () => {
      // schlägt VOR jeglicher Provider-Instanziierung fehl — kontrollierter Abbruch
      expect(() => getModel('mistral')).toThrow(ModelCostPolicyError);
      expect(() => getModel('mistral', undefined)).toThrow(ModelCostPolicyError);
    });
    // unbeschränkt kein ModelCostPolicyError (egal ob der Key fehlt)
    try {
      getModel('mistral');
    } catch (err) {
      expect(err).not.toBeInstanceOf(ModelCostPolicyError);
    }
  });

  it('ausdrückliches Ultra-Ziel bleibt im Ultra-Kontext erlaubt', () => {
    runWithModelCostPolicy(dePolicy(true), () => {
      try {
        getModel('mistral', 'mistral-large-4');
      } catch (err) {
        expect(err).not.toBeInstanceOf(ModelCostPolicyError);
      }
    });
  });
});

describe('Bild-Defaults im DE-Kontext (BFL nur bei bewusster Wahl, Referenzen nie über Melious)', () => {
  it('Sharepic-Szenenhintergrund: ohne Referenz regolo-image, mit Referenz (Personenfoto) BFL flux-klein', () => {
    expect(sceneModel().id).toBe('flux-pro');
    expect(sceneModel(true).id).toBe('flux-pro');
    runWithModelCostPolicy(dePolicy(), () => {
      expect(sceneModel().id).toBe('regolo-image');
      expect(sceneModel().backend).toBe('melious');
      // Referenzbild darf nie über Melious (nur Text-zu-Bild) — BFL Flux Klein
      expect(sceneModel(true).id).toBe('flux-klein');
      expect(sceneModel(true).backend).toBe('hosted');
    });
  });

  it('getImageModelForUser ohne gespeicherte Wahl: DE-Default regolo-image, sonst flux-pro', async () => {
    await runWithModelCostPolicy(dePolicy(), async () => {
      expect(await getImageModelForUser('u-de')).toBe('regolo-image');
    });
    expect(await getImageModelForUser('u-at')).toBe('flux-pro');
  });

  it('resolveImageEditModel (zentrale Wahl für ALLE Bearbeitungsrouten): Melious + Referenzen → BFL flux-klein', () => {
    // ohne Referenzbild bleibt Melious stehen (Text-zu-Bild ist sein Job)
    expect(resolveImageEditModel('regolo-image', 0)).toBe('regolo-image');
    // mit Referenzbildern darf nie Melious laufen — egal wie viele
    expect(resolveImageEditModel('regolo-image', 1)).toBe('flux-klein');
    expect(resolveImageEditModel('regolo-image', 10)).toBe('flux-klein');
    // BFL-Modelle bleiben unverändert (auch mit vielen Referenzen)
    expect(resolveImageEditModel('flux-klein', 4)).toBe('flux-klein');
    expect(resolveImageEditModel('flux-pro', 10)).toBe('flux-pro');
    expect(resolveImageEditModel('flux-max', 1)).toBe('flux-max');
  });
});

describe('laneTarget im DE-Kontext', () => {
  it('Mistral/Large-4-Lanes (default, sharepic, editor_ops) laufen auf Gemma', () => {
    runWithModelCostPolicy(dePolicy(), () => {
      for (const lane of [
        'default',
        'sharepic_headline',
        'editor_ops_board',
        'board_generation',
      ] as const) {
        const t = laneTarget(lane);
        expect(t.model).not.toMatch(/mistral-large/);
        expect(t.provider).not.toBe('mistral');
      }
    });
    // unbeschränkt bleibt default auf Large 4
    const t = laneTarget('default');
    expect(t.model).toBe('mistral-large-4');
  });
});
