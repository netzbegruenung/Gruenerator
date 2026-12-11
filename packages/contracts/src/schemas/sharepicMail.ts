/**
 * „Per Mail senden“ for a sharepic (#6490): the server renders it to PNGs
 * (`services/canvasRender/`) and mails them to the person's own address.
 *
 * There is deliberately no recipient field. The address comes from the
 * profile on the server, so the action cannot be used to mail anyone else.
 */
import { z } from 'zod';

/** A stored canvas the person can read; every page goes into the mail. */
export const sharepicMailBodySchema = z.object({ canvasId: z.string().uuid() });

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
