/**
 * Type definitions for Tool Handler Service
 */

/**
 * AI Provider types.
 *
 * Abgeleitet statt neu deklariert — dritte Kopie derselben Liste, aufgefallen
 * beim Hinzufügen von `'scaleway'` (siehe services/providers/types.ts).
 */
export type { ProviderName as AIProvider } from '../ai/providers.js';

/**
 * Claude/Bedrock tool format
 */
export interface ClaudeTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/**
 * OpenAI tool format
 */
export interface OpenAITool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * Union type for any tool format
 */
export type Tool = ClaudeTool | OpenAITool;

/**
 * Tool call from AI response
 */
export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

/**
 * Tool choice option
 */
export type ToolChoice = 'auto' | 'required' | { type: 'tool'; name: string };

/**
 * Tool payload for API requests
 */
export interface ToolPayload {
  tools?: Tool[] | undefined;
  tool_choice?: ToolChoice | undefined;
}
