/**
 * Eine Route sagt, WELCHES Modell läuft; was es kann und kostet, steht in
 * Tabellen nach Modellname (Vision/Denken in `modelDiscovery.ts`, Energie in
 * `energyFootprint.ts`). Die bleiben absichtlich getrennt — Messwerte haben
 * einen anderen Rhythmus als die Routenwahl —, aber ein Modellwechsel an einer
 * Route darf sie nicht vergessen: ein Modell ohne Vision-Eintrag liest als
 * `vision: false` und schickt Bilder still auf den Umweg, eines ohne
 * Energie-Koeffizienten fällt aus der Nutzungsrechnung.
 *
 * Ausgabe-Limits (`modelOutputLimits.ts`) stehen NICHT hier: ein Modell ohne
 * Eintrag wird bewusst nicht gedeckelt.
 */
import { TIER_ROUTES } from '@gruenerator/core/models';
import { describe, expect, it } from 'vitest';

import { hasEnergyCoefficients } from '../../usage/energyFootprint.js';
import { hasModelMetadata } from '../modelDiscovery.js';

const routeModels = [
  ...new Set(
    Object.values(TIER_ROUTES).flatMap((route) => [
      route.model,
      ...route.fallback.map((stage) => stage.model),
    ])
  ),
].sort();

/**
 * Lücken, die schon vor der Umstellung bestanden und hier festgehalten statt
 * still gelassen werden (die Liste ist in beide Richtungen exakt: eine
 * geschlossene Lücke macht den Test rot, bis der Eintrag fällt).
 * Ein fehlender Vision-Eintrag liest als `vision: false`; ihn zu ergänzen
 * ändert das Verhalten und ist deshalb nicht Teil der Routen-Umstellung.
 */
const KNOWN_MISSING_METADATA = [
  'Aleph-Alpha/Bienenelfe-1', // Testlane, Modell ohne Bilder
  'gemma-4-31b:eco', // `:balanced` hat den Eintrag, `:eco`/`:speed` nicht
  'gemma-4-31b:speed',
  'glm-5.3', // Panda-Ausweich, Textmodell
];
const KNOWN_MISSING_ENERGY = ['Aleph-Alpha/Bienenelfe-1', 'glm-5.3'];

describe('every model a route can run on has its property entries', () => {
  it('finds the models of the routes', () => {
    expect(routeModels.length).toBeGreaterThan(5);
  });

  it('lacks a vision/reasoning entry only where it is a known gap', () => {
    expect(routeModels.filter((m) => !hasModelMetadata(m))).toEqual(KNOWN_MISSING_METADATA);
  });

  it('lacks energy coefficients only where it is a known gap', () => {
    expect(routeModels.filter((m) => !hasEnergyCoefficients(m))).toEqual(KNOWN_MISSING_ENERGY);
  });
});
