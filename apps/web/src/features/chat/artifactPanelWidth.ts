// Minimum docked width of the artifact panel (24rem).
export const ARTIFACT_PANEL_MIN_WIDTH = 24 * 16;

/**
 * Docked panel width: half the chat column until the user drags the handle,
 * then their value. Always between the minimum and half the shell.
 */
export function resolvePanelWidth(userWidthPx: number | null, shellWidthPx: number): number {
  const max = Math.max(ARTIFACT_PANEL_MIN_WIDTH, Math.floor(shellWidthPx / 2));
  return Math.min(max, Math.max(ARTIFACT_PANEL_MIN_WIDTH, userWidthPx ?? max));
}
