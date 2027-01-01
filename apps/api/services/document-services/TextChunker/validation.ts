/**
 * Validation and estimation utilities for text chunking
 * Provides input validation and token/character estimation
 */

/**
 * Estimate token count for text
 * Uses rough heuristic: 1 token ≈ 4 characters for multilingual text
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;

  // For German and multilingual text, use conservative estimate
  // Cohere's tokenizer typically uses ~1 token per 4 characters
  return Math.ceil(text.length / 4);
}
