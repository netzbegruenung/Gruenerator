import { z } from 'zod';

/** postMessage `source` shared by everything the chat panel sends into its docked editor iframe. */
export const ARTIFACT_PANEL_MESSAGE_SOURCE = 'gruenerator-artifact-panel';

export const artifactExportFormatSchema = z.enum(['docx', 'pdf', 'xlsx']);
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

export const artifactPanelCommandSchema = z.discriminatedUnion('command', [
  artifactPanelExportCommandSchema,
  artifactPanelRefreshMetaCommandSchema,
]);
export type ArtifactPanelCommand = z.infer<typeof artifactPanelCommandSchema>;
