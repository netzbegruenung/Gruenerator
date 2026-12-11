/**
 * „Per Mail senden“ for a sharepic (#6490): the server renders it to PNGs
 * (`services/canvasRender/`) and mails them to the person's own address.
 *
 * There is deliberately no recipient field. The address comes from the
 * profile on the server, so the action cannot be used to mail anyone else.
 */
import { z } from 'zod';

import { sharepicChatPropsSchema } from './sharepicCreator.js';

export const sharepicMailBodySchema = z.discriminatedUnion('source', [
  /** A stored canvas (studio, or a chat sharepic that has been minted). Includes edits. */
  z.object({ source: z.literal('canvas'), canvasId: z.string().uuid() }),
  /** A chat sharepic that has no canvas yet: rendered from its creator props. */
  z.object({
    source: z.literal('creator'),
    props: sharepicChatPropsSchema,
    label: z.string().max(120).nullish(),
  }),
]);

export const sharepicMailResponseSchema = z.object({
  success: z.literal(true),
  /** The address the mail went to: the person's own. */
  sentTo: z.string(),
  /** One PNG attachment per page. */
  images: z.number().int().positive(),
});

export const sharepicMailErrorSchema = z.object({
  success: z.literal(false),
  error: z.string(),
});

export type SharepicMailBody = z.infer<typeof sharepicMailBodySchema>;
export type SharepicMailResponse = z.infer<typeof sharepicMailResponseSchema>;
export type SharepicMailError = z.infer<typeof sharepicMailErrorSchema>;
