import { z } from 'zod';

/** postMessage `source` shared by everything the chat panel sends into its docked editor iframe. */
export const ARTIFACT_PANEL_MESSAGE_SOURCE = 'gruenerator-artifact-panel';

// Additive only: the chat panel and the editor it embeds come from the same bundle,
// but a new value must still be ignored by an editor that does not own it.
export const artifactExportFormatSchema = z.enum([
  'docx',
  'pdf',
  'xlsx',
  'odt',
  'md',
  'txt',
  'ods',
  'csv',
]);
export type ArtifactExportFormat = z.infer<typeof artifactExportFormatSchema>;

/**
 * A command the chat panel sends to the editor iframe docked in it (same origin).
 * Sender: `ArtifactPanel`; receivers: the docs and sheets editor pages in embedded mode.
 */
export const artifactPanelExportCommandSchema = z.object({
  source: z.literal(ARTIFACT_PANEL_MESSAGE_SOURCE),
  command: z.literal('export'),
  format: artifactExportFormatSchema,
});

/** The doc was renamed (or otherwise changed) from outside: re-read title and metadata. */
export const artifactPanelRefreshMetaCommandSchema = z.object({
  source: z.literal(ARTIFACT_PANEL_MESSAGE_SOURCE),
  command: z.literal('refresh_meta'),
});

/**
 * A chat edit was just applied: mark the new passages in the editor. Local only —
 * the receiver shows a decoration, it never writes to the document.
 */
export const artifactPanelHighlightPassagesCommandSchema = z.object({
  source: z.literal(ARTIFACT_PANEL_MESSAGE_SOURCE),
  command: z.literal('highlight_passages'),
  passages: z.array(z.string()).max(50),
});

export const artifactPanelCommandSchema = z.discriminatedUnion('command', [
  artifactPanelExportCommandSchema,
  artifactPanelRefreshMetaCommandSchema,
  artifactPanelHighlightPassagesCommandSchema,
]);
export type ArtifactPanelCommand = z.infer<typeof artifactPanelCommandSchema>;
