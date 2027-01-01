/**
 * MCP elicitation: a connected server asks the person for input while one of
 * its tools is running. The API turns the MCP request schema (several spellings
 * of the same choice, titles in three places) into this flat field list, so no
 * client has to know the MCP variants.
 */
import { z } from 'zod';

export const mcpElicitationFieldFormatSchema = z.enum(['email', 'uri', 'date', 'date-time']);

const fieldBase = {
  /** Property name in the server's schema: the key of the answer. */
  name: z.string(),
  label: z.string(),
  description: z.string().nullish(),
  required: z.boolean(),
};

export const mcpElicitationOptionSchema = z.object({ value: z.string(), label: z.string() });

export const mcpElicitationFieldSchema = z.discriminatedUnion('type', [
  z.object({
    ...fieldBase,
    type: z.literal('text'),
    format: mcpElicitationFieldFormatSchema.nullish(),
    minLength: z.number().nullish(),
    maxLength: z.number().nullish(),
    default: z.string().nullish(),
  }),
  z.object({
    ...fieldBase,
    type: z.literal('number'),
    integer: z.boolean(),
    minimum: z.number().nullish(),
    maximum: z.number().nullish(),
    default: z.number().nullish(),
  }),
  z.object({ ...fieldBase, type: z.literal('boolean'), default: z.boolean().nullish() }),
  z.object({
    ...fieldBase,
    type: z.literal('select'),
    options: z.array(mcpElicitationOptionSchema),
    default: z.string().nullish(),
  }),
  z.object({
    ...fieldBase,
    type: z.literal('multiselect'),
    options: z.array(mcpElicitationOptionSchema),
    minItems: z.number().nullish(),
    maxItems: z.number().nullish(),
    default: z.array(z.string()).nullish(),
  }),
]);
export type McpElicitationField = z.infer<typeof mcpElicitationFieldSchema>;

const elicitationBase = {
  elicitationId: z.string().guid(),
  /** Name of the asking connector. Always shown: the text is the server's, not ours. */
  serverName: z.string(),
  message: z.string(),
  /** How long the server's call is held open for the answer. */
  timeoutSeconds: z.number(),
};

/** SSE `mcp_elicitation`: the question, sent while the turn keeps running. */
export const mcpElicitationSchema = z.discriminatedUnion('mode', [
  z.object({
    ...elicitationBase,
    mode: z.literal('form'),
    fields: z.array(mcpElicitationFieldSchema),
  }),
  z.object({ ...elicitationBase, mode: z.literal('url'), url: z.string() }),
]);
export type McpElicitation = z.infer<typeof mcpElicitationSchema>;

export const mcpElicitationOutcomeSchema = z.enum(['accept', 'decline', 'cancel', 'timeout']);
export type McpElicitationOutcome = z.infer<typeof mcpElicitationOutcomeSchema>;

/** SSE `mcp_elicitation_resolved`. Never carries the answer itself. */
export const mcpElicitationResolvedSchema = z.object({
  elicitationId: z.string(),
  outcome: mcpElicitationOutcomeSchema,
});
export type McpElicitationResolved = z.infer<typeof mcpElicitationResolvedSchema>;

export const mcpElicitationContentSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])
);
export type McpElicitationContent = z.infer<typeof mcpElicitationContentSchema>;

export const mcpElicitationAnswerBodySchema = z.object({
  action: z.enum(['accept', 'decline']),
  /** Form mode with `accept` only. */
  content: mcpElicitationContentSchema.nullish(),
});
export type McpElicitationAnswer = z.infer<typeof mcpElicitationAnswerBodySchema>;

export const mcpElicitationIdParamsSchema = z.object({ elicitationId: z.string().guid() });
