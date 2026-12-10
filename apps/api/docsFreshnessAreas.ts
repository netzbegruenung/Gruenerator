/**
 * Which doc folders a source change can affect.
 *
 * Split out of `check-docs-freshness.ts` so it can be tested: that script runs
 * `main()` on import and reaches for the Claude Agent SDK, so nothing inside it
 * is reachable from a test. This map has now under-triggered twice in silence
 * (Office, then the provider/energy claims), and the failure mode gives no
 * signal at all — the audit runs, finds no folder, and reports success.
 */

// In-app product tours audited as pseudo-docs under the virtual folder
// "touren/": the step titles/descriptions are UI claims exactly like doc prose,
// they just live in TS modules instead of markdown.
export const TOURS_FOLDER = 'touren';
// The repo-root README is audited as a pseudo-doc under the virtual folder
// "readme/": its feature list, workspace tables, command list and provider
// claims drift against the code exactly like doc prose does.
export const README_FOLDER = 'readme';

// Topic folders in Docusaurus. Overview pages, archives and internal notes
// have no app workflows to audit.
export const SCOPE_FOLDERS = [
  'basics',
  'features/chat',
  'features/texte-dokumente',
  'features/bilder-videos',
  'features/wissen-projekte',
  'features/einrichten',
  'guides/texte-dokumente',
  'guides/bilder-videos',
  'guides/wissen-projekte',
  'guides/einrichten',
  'guides/verbinden',
  'sonstiges',
] as const;

const WEB_NAVIGATION =
  'apps/web/src/components/layout/Sidebar, apps/web/src/features/workplace, apps/web/src/config/sidebarFavouritesConfig.ts, apps/web/src/config/toolRegistry.ts, apps/web/src/utils/startpage.ts';
const KNOWLEDGE_AND_PROJECTS = 'apps/web/src/features/notebook, apps/web/src/features/groups';
const SETTINGS =
  'apps/web/src/features/wolke, apps/web/src/features/user-defaults, apps/web/src/features/settings';

/**
 * Doc folder → source paths for audit hints and PR document selection.
 * Keep these paths covered by the workflow's `paths:` filter.
 */
export const AREA_HINTS: Record<string, string> = {
  // The self-description articles also make provider and energy claims.
  basics:
    'apps/api/services/ai, apps/api/services/usage/energyFootprint.ts, apps/api/services/transcription, apps/api/services/voice, packages/core/src/models',
  'features/chat': `${WEB_NAVIGATION}, packages/chat, apps/web/src/features/chat, apps/web/src/features/models, apps/api/routes/chat, apps/api/agents/langgraph/ChatGraph, apps/api/services/ai, packages/contracts/src/schemas`,
  'features/texte-dokumente': `${WEB_NAVIGATION}, apps/web/src/features/docs, apps/web/src/features/sheets, apps/web/src/features/presentations, apps/web/src/features/boards, apps/web/src/features/explainables, apps/web/src/features/podcasts, apps/web/src/features/sites, packages/sheets, packages/presentations, packages/docs, packages/chat/src/editor-surface, packages/contracts/src/schemas`,
  'features/bilder-videos':
    'apps/web/src/features/image-studio, apps/web/src/features/studio, apps/web/src/features/parteitage, packages/canvas-editor',
  'features/wissen-projekte': `${WEB_NAVIGATION}, ${KNOWLEDGE_AND_PROJECTS}, apps/web/src/features/trash`,
  'features/einrichten': `${WEB_NAVIGATION}, apps/web/src/features/agents, apps/web/src/features/agentura, apps/web/src/features/marketplace, packages/chat`,
  'guides/texte-dokumente': `${WEB_NAVIGATION}, packages/chat, apps/web/src/features/chat, apps/web/src/features/docs, apps/web/src/features/vertonen, apps/web/src/features/uebersetzer, packages/docs`,
  'guides/bilder-videos':
    'apps/web/src/features/image-studio, apps/web/src/features/studio, apps/web/src/features/videoeditor, apps/web/src/features/subtitler, packages/canvas-editor, packages/chat/src/components/message-parts',
  'guides/wissen-projekte': `${WEB_NAVIGATION}, ${KNOWLEDGE_AND_PROJECTS}`,
  'guides/einrichten': `${WEB_NAVIGATION}, ${SETTINGS}, apps/web/src/features/groups, apps/web/src/features/agents, apps/web/src/features/recurring-tasks`,
  'guides/verbinden': `${SETTINGS}, apps/web/src/features/mcp, apps/api/routes/connections, apps/api/routes/mcp-server`,
  sonstiges: SETTINGS,
  // Every surface a tour steps through, plus the tour modules themselves.
  [TOURS_FOLDER]:
    'apps/web/src/features/tours, apps/web/src/features/workplace, apps/web/src/components/layout/Sidebar, apps/web/src/features/docs, apps/web/src/features/sheets, apps/web/src/features/presentations, apps/web/src/features/image-studio, packages/canvas-editor, packages/presentations',
  // README claims are structural (workspace layout, commands, AI providers).
  [README_FOLDER]:
    'pnpm-workspace.yaml, package.json, turbo.json, .env.example, apps/api/services/ai',
};

export function sourceHintForDoc(docPath: string): string | null {
  const folder = Object.keys(AREA_HINTS).find((candidate) => docPath.startsWith(`${candidate}/`));
  return folder ? AREA_HINTS[folder] : null;
}

/**
 * Reverse of {@link AREA_HINTS}: given the source files a PR changed, which doc
 * folders could be affected. Coarse (folder-level) on purpose — each folder
 * holds only a few docs, and the AI audit filters false positives downstream.
 */
export function foldersForChangedFiles(changedFiles: string[]): string[] {
  const affected = new Set<string>();
  for (const [folder, dirsCsv] of Object.entries(AREA_HINTS)) {
    const prefixes = dirsCsv
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);
    if (changedFiles.some((f) => prefixes.some((p) => matchesPrefix(f, p)))) {
      affected.add(folder);
    }
  }
  return [...affected];
}

/**
 * A hint entry names either a directory or a single file, and both have to match
 * on a path boundary.
 *
 * A bare `startsWith` does not: `apps/api/services/ai` would also claim
 * `apps/api/services/aiSearchAgent.ts` — the file that made this concrete until
 * it was deleted (16.08.2026, toter Dienst ohne Aufrufer). Every edit to it
 * would have dragged three doc folders into the audit for nothing. No tracked
 * file collides this way today, which is exactly why the boundary check has to
 * stay: the next `services/ai…`-sibling would reintroduce it silently.
 * Over-triggering is the mild direction of this bug — the audit is advisory and
 * the agent filters false positives — but it costs one agent run per doc and
 * teaches people to skim past the comment it posts.
 */
function matchesPrefix(changedFile: string, prefix: string): boolean {
  return changedFile === prefix || changedFile.startsWith(`${prefix}/`);
}

/**
 * The docs Docusaurus leaves out of the build (`docs.exclude` in
 * `documentation/docusaurus.config.ts`), as a predicate over paths relative to
 * `documentation/docs/`.
 *
 * Read from the config source instead of copied: an unpublished page is parked,
 * not stale, and auditing it files an issue nobody can act on (#4646 asked to
 * delete the Chrome-extension page, whose extension is waiting for the Web
 * Store). Throws when the block is missing, so a reformatted config fails loudly
 * instead of silently auditing everything again.
 */
export function unpublishedDocMatcher(configSource: string): (docPath: string) => boolean {
  const block = /\bexclude:\s*\[([^\]]*)\]/.exec(configSource);
  if (!block) throw new Error("No 'docs.exclude' array found in docusaurus.config.ts");
  const entries = [...block[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  if (entries.length === 0) throw new Error("Parsed 'docs.exclude' but found no entries");
  return (docPath) =>
    entries.some((entry) =>
      entry.endsWith('/**') ? docPath.startsWith(entry.slice(0, -2)) : docPath === entry
    );
}
