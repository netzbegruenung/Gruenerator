/**
 * Zod schemas for AI model preferences endpoints.
 *
 * Per-user toggle of which chat models appear in the model picker.
 * Stored under `profiles.user_defaults.models`.
 */
import { z } from 'zod';

import { imageModelIdSchema } from './imageModelPreference.js';

/**
 * F0: die Werte stehen in `profiles.user_defaults.models` und in bereits
 * ausgelieferten Mobile-Bundles. Die Größen-Lanes kamen additiv dazu; die drei
 * Vendor-IDs bleiben gültig und werden serverseitig auf ihre Lane abgebildet
 * (`resolveTextModelId` in @gruenerator/core/models).
 */
export const modelIdSchema = z.enum([
  'gruenerator-small',
  'gruenerator-medium',
  'gruenerator-ultra',
  'gruenerator-panda',
  'greenpt',
  // Additiv seit 18.12.2026 (Hase im Modellwähler).
  'gruenerator-speed',
  // Additiv seit 19.12.2026: Testroute, nur Admins und Dev-Bypass.
  'gruenerator-test',
  // Veraltet — nur noch entgegengenommen, nicht mehr angeboten.
  'mistral-medium-3.5',
  'litellm',
  'gemma-litellm',
]);

export const modelPreferenceSchema = z.object({
  enabled: z.boolean(),
});

export const modelPreferencesMapSchema = z.record(z.string(), modelPreferenceSchema);

export const modelPreferencesResponseSchema = z.object({
  success: z.boolean(),
  preferences: modelPreferencesMapSchema,
  defaults: modelPreferencesMapSchema,
  /**
   * Additiv seit 19.12.2026: die Modelle, die dieses Konto einschalten darf.
   * Ohne das sähe ein ausgeblendetes Panda aus wie ein nicht freigeschaltetes.
   */
  available: z.array(modelIdSchema).optional(),
});

/**
 * Ob nachgedacht wird. Zweimal verwendet: als Einstellung je Modell
 * (Einstellungen → KI-Modelle, Map unter `profiles.user_defaults.chat.reasoning`,
 * Schlüssel `<stufe>:<variante>` bzw. die Stufe ohne Varianten, gelesen mit
 * `reasoningPreferenceOf`) und als Wahl pro Zug („Gründlich nachdenken“ im
 * Composer, `reasoning` am Stream-Body, angewendet in `applyReasoningPreference`).
 * F0: die Werte stehen in Profilen. `auto` oder fehlend = die Stufe und die
 * Auto-Regel entscheiden; `on` denkt auch bei Speed und hebt den Gemma-Pin im
 * Loop auf (nicht bei Bienenelfe, das bis an die Frist denkt); `off` denkt nie.
 */
export const reasoningPreferenceSchema = z.enum(['auto', 'on', 'off']);
export type ReasoningPreference = z.infer<typeof reasoningPreferenceSchema>;

export const updateModelPreferenceBodySchema = z.object({
  modelId: modelIdSchema,
  enabled: z.boolean(),
});

export const modelPreferencesErrorResponseSchema = z.object({
  error: z.string(),
});

/**
 * Wo die wählbaren Modelle rechnen und wie sauber (Einstellungen → KI-Modelle):
 * Standort, Kühlung, PUE, WUE, Strommix des Landes und Schulnoten. Abgeleitet
 * in `apps/api/services/usage/modelSites.ts`; die Noten rechnen mit dem
 * Jahresmittel, der Live-Wert (Nowtricity) ist nur Anzeige.
 */
export const siteValueKindSchema = z.enum(['published', 'assumed', 'unknown']);
export type SiteValueKind = z.infer<typeof siteValueKindSchema>;

/** Von–bis; bei einem genauen Wert sind beide Enden gleich. */
export const spanSchema = z.object({ low: z.number(), high: z.number() });
export type Span = z.infer<typeof spanSchema>;

export const aiProviderOverviewSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** ISO-Ländercode des Firmensitzes. */
  seat: z.string(),
  /** Wo gerechnet wird; `live` nur mit Nowtricity-Schlüssel. */
  regions: z.array(
    z.object({
      country: z.string(),
      live: z.object({ value: z.number(), at: z.string() }).nullable(),
    })
  ),
  cooling: z.string(),
  /** Jahresmittel des Landes in g CO₂/kWh, ortsbasiert — Grundlage der CO₂-Note. */
  grid: z.object({
    /** `null` = Land unbekannt und keine Spanne. */
    yearly: z.number().nullable(),
    yearlySource: z.string(),
    kind: siteValueKindSchema,
    /** Von–bis, wenn das Land offen ist; `yearly` ist dann das Mittel. */
    range: z.object({ low: z.number(), high: z.number() }).nullable(),
  }),
  /** `value: null` = nicht veröffentlicht; bei einer Spanne ist `value` das Mittel. */
  pue: z.object({
    value: z.number().nullable(),
    kind: siteValueKindSchema,
    range: z.object({ low: z.number(), high: z.number() }).nullable(),
    source: z.string().nullable(),
  }),
  wue: z.object({ low: z.number(), high: z.number() }).nullable(),
  wueKind: siteValueKindSchema,
  sources: z.array(z.string()),
});
export type AiProviderOverview = z.infer<typeof aiProviderOverviewSchema>;

/**
 * Wie viel ein Modell je Wort rechnet, als Stufe nach den aktiven Parametern.
 * Keine Note: mehr Rechnen kann auch bessere Antworten heißen.
 */
export const computeLevelSchema = z.enum(['very_low', 'low', 'medium', 'high', 'very_high']);
export type ComputeLevel = z.infer<typeof computeLevelSchema>;

export const modelComputeSchema = z.object({
  /** Aktive Parameter je Token in Milliarden (bei MoE weniger als `totalB`). */
  activeB: z.number(),
  totalB: z.number(),
  /** Genauigkeit beim Anbieter (`BF16`, `NVFP4` …); `null` = unbekannt, `kind` sagt, ob angenommen. */
  precision: z.string().nullable(),
  level: computeLevelSchema,
  kind: siteValueKindSchema,
});
export type ModelCompute = z.infer<typeof modelComputeSchema>;

/**
 * Geschätzte Wirkung je 1000 erzeugter Token: Strom am Chip aus den aktiven
 * Parametern, CO₂ = Strom × PUE × Strommix, Wasser = Strom × WUE. `null`, wenn
 * ein Faktor fehlt.
 */
export const modelImpactSchema = z.object({
  /** Wh am Chip, ohne Rechenzentrum. */
  wh: z.number(),
  /** Gramm CO₂. */
  co2: spanSchema.nullable(),
  /** Milliliter Wasser im Rechenzentrum. */
  water: spanSchema.nullable(),
});
export type ModelImpact = z.infer<typeof modelImpactSchema>;

/**
 * Note 1 (sehr gut) bis 6; bei einer Spanne gilt das Mittel, `…Range` nennt die
 * Enden. `co2` und `water` gelten dem Rechenzentrum (je kWh, ohne Modellgröße),
 * `overall` der Antwort (je 1000 Token).
 */
export const modelGradesSchema = z.object({
  co2: z.number().nullable(),
  co2Range: z.object({ best: z.number(), worst: z.number() }).nullable(),
  water: z.number().nullable(),
  waterRange: z.object({ best: z.number(), worst: z.number() }).nullable(),
  /** Ob Strommix, PUE, WUE und Genauigkeit veröffentlicht sind; zählt nicht zur Gesamtnote. */
  transparency: z.number(),
  /** Mittel aus CO₂ und Wasser je 1000 Token; `null`, wenn ein Faktor fehlt. */
  overall: z.number().nullable(),
});
export type ModelGrades = z.infer<typeof modelGradesSchema>;

export const modelOverviewSchema = z.object({
  tier: z.string(),
  variant: z.string(),
  provider: z.string(),
  compute: modelComputeSchema,
  impact: modelImpactSchema,
  grades: modelGradesSchema,
  sources: z.array(z.string()),
});
export type ModelOverview = z.infer<typeof modelOverviewSchema>;

/** Je Bildmodell nur die Transparenz: für Bilder kennen wir weder Strom je Bild noch den Ort. */
export const imageModelSiteSchema = z.object({
  id: imageModelIdSchema,
  provider: z.string(),
  transparency: z.number(),
});
export type ImageModelSite = z.infer<typeof imageModelSiteSchema>;

export const modelSitesResponseSchema = z.object({
  providers: z.array(aiProviderOverviewSchema),
  /** Je wählbarem Modell: Anbieter, Rechenaufwand und die Noten, die dem Modell gehören. */
  models: z.array(modelOverviewSchema),
  images: z.array(imageModelSiteSchema),
});
export type ModelSitesResponse = z.infer<typeof modelSitesResponseSchema>;
