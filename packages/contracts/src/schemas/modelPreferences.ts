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
});

/**
 * Ob der Chat nachdenkt (Einstellungen → KI-Modelle, gespeichert unter
 * `profiles.user_defaults.chat.reasoning`). F0: die Werte stehen in Profilen.
 * `auto` = die Stufe und die Auto-Regel entscheiden; `on` denkt auch bei Speed
 * und hebt den Gemma-Pin im Loop auf (nicht bei Bienenelfe, das bis an die
 * Frist denkt); `off` denkt nie.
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
