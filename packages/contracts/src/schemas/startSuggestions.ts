/**
 * Zod schemas for the personalized suggestions under the start-page composer
 * (`GET /api/start-suggestions`). A model writes them from the person's recent
 * chats, documents and memories; the endpoint never waits for it.
 */
import { z } from 'zod';

/** Which icon a suggestion carries — what the Grünerator would produce. */
export const startSuggestionKindSchema = z.enum(['image', 'text', 'research']);
export type StartSuggestionKind = z.infer<typeof startSuggestionKindSchema>;

export const startSuggestionSchema = z.object({
  text: z.string().min(1).max(140),
  kind: startSuggestionKindSchema,
});
export type StartSuggestion = z.infer<typeof startSuggestionSchema>;

/**
 * - `ready`: personal suggestions.
 * - `generating`: personal ones are being written; the list is the starter set
 *   for now, ask again in a few seconds.
 * - `fallback`: personalization is not possible; the list is the starter set.
 */
export const startSuggestionsStatusSchema = z.enum(['ready', 'generating', 'fallback']);
export type StartSuggestionsStatus = z.infer<typeof startSuggestionsStatusSchema>;

export const startSuggestionsResponseSchema = z.object({
  status: startSuggestionsStatusSchema,
  suggestions: z.array(startSuggestionSchema).max(5),
});
export type StartSuggestionsResponse = z.infer<typeof startSuggestionsResponseSchema>;

export const startSuggestionsErrorResponseSchema = z.object({ message: z.string() });
