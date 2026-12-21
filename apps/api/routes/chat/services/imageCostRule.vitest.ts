/**
 * DE-Bildkosten-Regel (Plan docs/superpowers/plans/2026-12-15-de-modellkosten.md).
 *
 * Die Regel hielt bis 19.12.2026 auch Mistral Large 4 von DE-Konten fern; Large 4
 * ist aus dem Routing, geblieben ist die Bildwahl: DE-Konten ausserhalb der
 * BGSt bekommen FLUX.2 klein über Melious (mit Referenzbildern BFL Flux Klein).
 */
import { describe, expect, it, vi } from 'vitest';

// Profil-Lookup für getImageModelForUser: kein gespeicherter Bild-Default.
vi.mock('../../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => ({ user_defaults: {} }) }),
}));

import { sceneModel } from '../../../services/sharepicCreator/sceneBackground.js';
import { resolveImageEditModel } from '../../../services/flux/referenceImages.js';
import { getImageModelForUser } from '../../../services/user/imageModelPreference.js';
import {
  modelCostPolicyFor,
  runWithModelCostPolicy,
  type ModelCostPolicy,
} from '../../../services/ai/modelCostPolicy.js';

const dePolicy = (): ModelCostPolicy =>
  modelCostPolicyFor({ instanceId: 'production', country: 'DE', userId: 'u-de' });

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
