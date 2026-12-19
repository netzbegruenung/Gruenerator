/**
 * Zod schemas for AI model preferences endpoints.
 *
 * Per-user toggle of which chat models appear in the model picker.
 * Stored under `profiles.user_defaults.models`.
 */
import { z } from 'zod';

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

export const updateModelPreferenceBodySchema = z.object({
  modelId: modelIdSchema,
  enabled: z.boolean(),
});

/**
 * Wohin die Eingaben einer Person gehen: je Stufe des Modellwählers und je
 * Funktion die Kette aus Anbieter und Modell, erste Stufe zuerst. Der Server
 * leitet sie aus seinen Routing-Tabellen ab (`services/ai/routingOverview.ts`),
 * damit die Einstellungen nie eine zweite Liste pflegen.
 */
export const aiRoutingProviderSchema = z.enum([
  'mistral',
  'litellm',
  'melious',
  'greenpt',
  'cortecs',
  'hetzner',
  'staan',
  'bfl',
]);
export type AiRoutingProvider = z.infer<typeof aiRoutingProviderSchema>;

export const aiRoutingFeatureIdSchema = z.enum([
  'notebook',
  'dokumente',
  'boards',
  'sharepics',
  'explainables',
  'podcasts',
  'transkription',
  'websuche',
  'reranking',
  'bilder',
]);
export type AiRoutingFeatureId = z.infer<typeof aiRoutingFeatureIdSchema>;

export const aiRoutingStepSchema = z.object({
  provider: aiRoutingProviderSchema,
  model: z.string().nullable(),
});
export type AiRoutingStep = z.infer<typeof aiRoutingStepSchema>;

export const modelRoutingResponseSchema = z.object({
  /** Nur Stufen, die das Konto nutzen darf; `auto` ist „Ausgewogen". */
  tiers: z.array(
    z.object({
      modelId: z.union([modelIdSchema, z.literal('auto')]),
      steps: z.array(aiRoutingStepSchema),
    })
  ),
  features: z.array(
    z.object({ id: aiRoutingFeatureIdSchema, steps: z.array(aiRoutingStepSchema) })
  ),
});
export type ModelRoutingResponse = z.infer<typeof modelRoutingResponseSchema>;

export const modelPreferencesErrorResponseSchema = z.object({
  error: z.string(),
});
