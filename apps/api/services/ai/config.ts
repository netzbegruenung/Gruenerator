/**
 * AI Generation Configuration
 * Content-type-specific generation parameters
 *
 * This module centralizes all the temperature, max_tokens, and top_p logic
 * that was previously scattered across adapters. These settings are critical
 * for achieving appropriate output quality for different content types.
 */

export interface GenerationConfig {
  temperature: number;
  /** `null` = send no `max_tokens`, let the model's own ceiling apply. */
  maxTokens: number | null;
  topP: number;
}

export interface GenerationOptions {
  type?: string | undefined;
  temperature?: number | undefined;
  maxTokens?: number | undefined;
  topP?: number | undefined;
}

/**
 * Temperature defaults by content type
 * Lower = more deterministic, higher = more creative
 *
 * - Sharepics (0.1): Very consistent, structured output
 * - Press releases (0.3): Professional, consistent tone
 */
const TYPE_TEMPERATURE_DEFAULTS: Record<string, number> = {
  // Formal/structured content
  presse: 0.3,
  antrag: 0.2,
  kleine_anfrage: 0.2,
  grosse_anfrage: 0.2,
  generator_config: 0.1,
  crawler_agent: 0.1,
  web_search_summary: 0.2,
  leichte_sprache: 0.3,
  image_picker: 0.2,
  qa_tools: 0.3,
  chat_rerank: 0,
};

/**
 * Types whose answer is a whole ARTIFACT and therefore gets NO output cap.
 *
 * Everything without an entry falls to the 4096 default below — which is what a
 * six-slide deck with a source matrix, and a researched sheet, were generated
 * under. Measured live on 03.08.2026:
 *
 *   Output token budget exhausted (finish_reason=length) for type=doc_generation,
 *   model=mistral-medium-2604 … outputTokens: 4096
 *   → [GenerateStructured] [sheet] attempt 1: no tool call, recovered from text
 *
 * The second line is the damage: the lax parser salvaged the torso of a cut-off
 * JSON and the turn reported success.
 *
 * A HIGHER number would only move the cliff. Nobody can say in advance how long
 * a document the person asked for is, and a number picked here is wrong in both
 * directions — too low it truncates, too high it exceeds a fallback model's own
 * limit and errors. `null` sends no `max_tokens` at all and lets the model's own
 * ceiling apply, which is the only bound that is actually correct per model.
 *
 * The cliff itself doesn't go away, it moves to the model's own ceiling — a
 * 12-card board with priorities/assignees/dependencies can still exceed
 * mistral-medium-2604's 16384-token limit. That case IS handled by the same
 * repair-then-torso logic as above (`aiObject` in `generate.ts`), it just needed
 * its truncation detection widened to also catch a forced tool call that got
 * cut off before producing any parseable result (see the `noToolDespiteForced`
 * comment there) — a provider can report a "tool call" finish reason even
 * when the arguments themselves were truncated mid-stream.
 */
const UNCAPPED_TYPES: ReadonlySet<string> = new Set([
  'doc_generation',
  'board_generation',
  // A Vorlesefassung rewrites a source of up to SPEECH_MAX_TEXT_CHARS and its
  // prompt forbids shortening. At the 4096 default the answer comes back cut
  // mid-sentence with a 200 — the worst shape, because nothing looks wrong.
  'voice_script',
  // Same shape: a protocol cut mid-sentence looks finished.
  'protokoll',
]);

/**
 * Determine temperature based on content type and platform
 */
export function determineTemperature(options: GenerationOptions): number {
  const { type, temperature } = options;

  // Explicit temperature takes precedence
  if (typeof temperature === 'number') {
    return temperature;
  }

  // Sharepic types are very structured
  if (type?.startsWith('sharepic_')) {
    return 0.1;
  }

  // Type-specific defaults
  if (type && TYPE_TEMPERATURE_DEFAULTS[type] !== undefined) {
    return TYPE_TEMPERATURE_DEFAULTS[type];
  }

  // General default
  return 0.35;
}

/**
 * Determine max tokens based on content type and platform
 */
export function determineMaxTokens(options: GenerationOptions): number | null {
  const { type, maxTokens } = options;

  // Explicit max tokens takes precedence
  if (typeof maxTokens === 'number') {
    return maxTokens;
  }

  // Image picker: the answer is short by its prompt, not by the cap (#5467).
  if (type === 'image_picker') {
    return 8000;
  }

  // Artifact types run without a cap (see UNCAPPED_TYPES).
  if (type && UNCAPPED_TYPES.has(type)) {
    return null;
  }

  // Default
  return 4096;
}

/**
 * Determine top_p based on content type and platform
 */
export function determineTopP(options: GenerationOptions): number {
  const { type, topP, temperature } = options;

  // Explicit top_p takes precedence
  if (typeof topP === 'number') {
    return topP;
  }

  // Sharepic types
  if (type?.startsWith('sharepic_')) {
    return 0.7;
  }

  // Image picker
  if (type === 'image_picker') {
    return 0.8;
  }

  // Temperature-based defaults
  const effectiveTemp = temperature ?? determineTemperature(options);
  // Greedy sampling (temp=0) requires top_p=1 on Mistral
  if (effectiveTemp === 0) return 1.0;
  if (effectiveTemp <= 0.3) return 0.85;
  if (effectiveTemp <= 0.5) return 0.9;

  return 1.0;
}

/**
 * Get complete generation config for a request
 */
export function getGenerationConfig(options: GenerationOptions): GenerationConfig {
  return {
    temperature: determineTemperature(options),
    maxTokens: determineMaxTokens(options),
    topP: determineTopP(options),
  };
}
