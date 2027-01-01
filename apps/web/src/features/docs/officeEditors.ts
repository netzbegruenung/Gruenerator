// The editor chunks behind `/office/:id`, shared by the route's `lazy()` calls and the prefetch
// on a direct visit, so a prefetch warms exactly what the route renders. routes.ts (entry) loads
// `loadCollabDocRoute` from here: keep this file free of other imports.
export const loadCollabDocRoute = () => import('./CollabDocRoute');
export const loadDocsEditor = () => import('./DocsEditorPage');
export const loadSheetsEditor = () => import('../sheets/SheetsEditorPage');
export const loadPresentationsEditor = () => import('../presentations/PresentationsEditorPage');
export const loadPdfEditor = () => import('../pdf-editor/PdfEditorPage');

export function loadOfficeEditor(subtype: string | null | undefined): Promise<unknown> | null {
  if (subtype === 'canvas') return null; // Redirects to the canvas editor.
  if (subtype === 'sheets') return loadSheetsEditor();
  if (subtype === 'presentations') return loadPresentationsEditor();
  if (subtype === 'pdf') return loadPdfEditor();
  return loadDocsEditor();
}
