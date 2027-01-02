/**
 * Drift guard: transient status messages go through the central announcer
 * (`announce()` / `useAnnouncement()` / `FieldError` from `@gruenerator/ui`),
 * not through a live region of their own (#6266).
 *
 * A region that mounts together with its text ("render <p role="status"> when
 * done") is read by some screen readers and silently skipped by others; the
 * announcer's two regions exist from the start, so every change is read.
 *
 * What may keep `role="alert"`, `role="status"` or `aria-live` is a persistent
 * state that stays on screen as long as it is true — a loading view, a load
 * error that replaces the content, an empty state — plus the ui primitives that
 * render such states. Those are listed below, per file, with the exact number of
 * hits. The list is exact in both directions: a new region fails, and so does a
 * stale entry, so a converted file leaves the list in the same change.
 *
 * Comment lines are not counted.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));

const LIVE_REGION = /role="(alert|status)"|aria-live=|role=\{[^}]*'(alert|status)'/g;

const STATE = 'loading, load error, empty or limit state that stays while true';
const PRIMITIVE = 'ui primitive for persistent states';
const PUBLIC_PAGE =
  'server-rendered page without React, so without the announcer; there from the start, filled by siteShare.ts';

/** file → [hits, why the region is persistent]. */
const PERSISTENT: Record<string, [number, string]> = {
  'apps/web/src/components/common/Spinner.tsx': [1, STATE],
  'apps/web/src/components/routing/AuthSplash.tsx': [2, STATE],
  'apps/web/src/components/routing/HeroSplash.tsx': [1, STATE],
  'apps/web/src/features/admin/tabs/ContentSyncTab.tsx': [1, STATE],
  'apps/web/src/features/admin/tabs/GlossarTab.tsx': [1, STATE],
  'apps/web/src/features/admin/tabs/OffboardingTab.tsx': [3, STATE],
  'apps/web/src/features/admin/tabs/ReportsTab.tsx': [1, STATE],
  'apps/web/src/features/admin/tabs/WrappedTab.tsx': [1, STATE],
  'apps/web/src/features/agents/AgentConversionDialog.tsx': [2, STATE],
  'apps/web/src/features/agentura/components/SharingPanel.tsx': [1, STATE],
  'apps/web/src/features/agentura/recipes/RecipeCreatorPage.tsx': [1, STATE],
  'apps/web/src/features/agentura/recipes/RecipeDialog.tsx': [2, STATE],
  'apps/web/src/features/chat/TemporaryChat.tsx': [1, STATE],
  'apps/web/src/features/boards/components/WhiteboardView.tsx': [1, STATE],
  'apps/web/src/features/explainables/ExplainablePage.tsx': [1, STATE],
  'apps/web/src/features/friends/FriendTileStates.tsx': [1, STATE],
  'apps/web/src/features/greendesk/GreendeskAuthPages.tsx': [1, STATE],
  'apps/web/src/features/greendesk/GreendeskDocsPage.tsx': [2, STATE],
  'apps/web/src/features/greendesk/GreendeskNotebooksPage.tsx': [2, STATE],
  'apps/web/src/features/image-studio/CanvasEditorRouteSkeleton.tsx': [2, STATE],
  'apps/web/src/features/image-studio/CanvasPresentMode.tsx': [1, STATE],
  'apps/web/src/features/image-studio/CollabCanvasStudioPage.tsx': [3, STATE],
  'apps/web/src/features/image-studio/components/CanvasShareAccess.tsx': [1, STATE],
  'apps/web/src/features/marketplace/add/OwnItemPicker.tsx': [2, STATE],
  'apps/web/src/features/marketplace/add/addKinds.tsx': [2, STATE],
  'apps/web/src/features/mcp/components/McpSection.tsx': [1, STATE],
  'apps/web/src/features/notebook/citation-pdf/CitationPdfViewer.tsx': [1, STATE],
  'apps/web/src/features/notebook/components/NotebookHubPage.tsx': [1, STATE],
  'apps/web/src/features/notebook/components/NotebookIndexingNotice.tsx': [2, STATE],
  'apps/web/src/features/notebook/manual-search/ResearchDocumentReader.tsx': [1, STATE],
  'apps/web/src/features/groups/components/project/widgets/ProjectCalendarCard.tsx': [1, STATE],
  'apps/web/src/features/next/NextPage.tsx': [1, STATE],
  'apps/web/src/features/next/NextView.tsx': [1, 'state of the request, there from the start'],
  'apps/web/src/features/meetings/MeetingsPage.tsx': [1, STATE],
  'apps/web/src/features/meetings/kalender/CalendarSurface.tsx': [1, STATE],
  'apps/web/src/features/meetings/kalender/MonthPicker.tsx': [
    1,
    'shown year, there from the start',
  ],
  'apps/web/src/features/meetings/components/LoadedMeeting.tsx': [1, STATE],
  'apps/web/src/features/meetings/termine/EditPollPage.tsx': [1, STATE],
  'apps/web/src/features/meetings/termine/PollPage.tsx': [1, STATE],
  'apps/web/src/features/meetings/termine/SaveBar.tsx': [1, 'progress line, there from the start'],
  'apps/web/src/features/meetings/termine/WeekEditor.tsx': [1, 'shown week, there from the start'],
  'apps/web/src/features/parteitage/ParteitagPage.tsx': [1, STATE],
  'apps/web/src/features/parteitage/ParteitageListPage.tsx': [1, STATE],
  'apps/web/src/features/pdf-editor/PdfEditorPage.tsx': [2, STATE],
  'apps/web/src/features/pdf-editor/PdfPublicViewer.tsx': [3, STATE],
  'apps/web/src/features/podcasts/PodcastPage.tsx': [2, STATE],
  'apps/web/src/features/settings/components/SettingsSkeleton.tsx': [1, STATE],
  'apps/web/src/features/settings/tabs/LandesverbandTab.tsx': [1, STATE],
  'apps/web/src/features/settings/tabs/MemoriesSection.tsx': [1, STATE],
  'apps/web/src/features/settings/tabs/privacy/SharedContentView.tsx': [2, STATE],
  'apps/web/src/features/settings/tabs/privacy/UploadedFilesView.tsx': [1, STATE],
  'apps/web/src/features/studio-tools/components/ProfilbildGalleryGrid.tsx': [1, STATE],
  'apps/web/src/features/studio-tools/pages/ProfilbildPage.tsx': [1, STATE],
  'apps/web/src/features/uebersetzer/UebersetzerPage.tsx': [1, STATE],
  'apps/web/src/features/video-ai/EndedScreen.tsx': [1, STATE],
  'apps/web/src/features/video-ai/KiSchnittProjectPage.tsx': [2, STATE],
  'apps/web/src/features/video-ai/ShareScreen.tsx': [1, STATE],
  'apps/web/src/features/video-ai/cut/SceneStage.tsx': [1, STATE],
  'apps/web/src/features/video-ai/material/MaterialTile.tsx': [1, STATE],
  'apps/web/src/features/videoeditor/VideoEditorPage.tsx': [2, STATE],
  'apps/web/src/features/wolke/components/WolkeFiles.tsx': [2, STATE],
  'apps/web/src/features/wolke/components/WolkeFolders.tsx': [2, STATE],
  'apps/web/src/features/wolke/components/WolkeShareDialog.tsx': [2, STATE],
  'apps/web/src/features/wrapped/StoryShell.tsx': [1, STATE],
  'packages/canvas-editor/src/CanvasEditorRouter.tsx': [1, STATE],
  'packages/canvas-editor/src/sidebar/sections/VorlagenSection.tsx': [1, STATE],
  'packages/chat/src/components/ConnectorTargetDialog.tsx': [1, STATE],
  'packages/chat/src/components/artifact-panel/PdfArtifactView.tsx': [1, STATE],
  'packages/chat/src/components/assistant-ui/elements/data-table.tsx': [2, STATE],
  'packages/chat/src/components/message-parts/CitationSidePanel.tsx': [1, STATE],
  'packages/chat/src/components/message-parts/ImageGenerationFrame.tsx': [1, STATE],
  'packages/chat/src/components/message-parts/SharepicBloom.tsx': [1, STATE],
  'packages/chat/src/components/message-parts/VisualBlock.tsx': [1, STATE],
  'packages/chat/src/components/thread/ShareThreadDialog.tsx': [
    1,
    'warning region, there from the start',
  ],
  'packages/chat/src/components/thread/ThreadLoadErrorBanner.tsx': [1, STATE],
  'packages/chat/src/components/thread/ThreadLoadingSkeleton.tsx': [1, STATE],
  'packages/collab/src/components/CollabUnavailable.tsx': [1, STATE],
  'packages/presentations/src/components/PresentMode.tsx': [1, STATE],
  'packages/shared/src/media-library/ui/MediaPickerGrid.tsx': [1, STATE],
  'packages/sites/src/blog/ArticlePreview.tsx': [1, STATE],
  'packages/sites/src/blog/BlogPanel.tsx': [3, STATE],
  'packages/sites/src/components/common/LoadErrorState.tsx': [1, STATE],
  'packages/sites/src/components/editor/common/AddItemButton.tsx': [1, STATE],
  'packages/sites-design/src/site/formats/CardParts.tsx': [1, PUBLIC_PAGE],
  'packages/sites-design/src/site/formats/LinksParts.tsx': [1, PUBLIC_PAGE],
  'packages/sites/src/components/editor/settings/ChatbotSettings.tsx': [2, STATE],
  'packages/sites/src/create/CreateFlow.tsx': [1, STATE],
  'packages/sites/src/editor/EditorSkeleton.tsx': [1, STATE],
  'packages/sites/src/editor/sidebar/PagePanel.tsx': [1, STATE],
  'packages/sites/src/pages/ChatbotPage.tsx': [1, STATE],
  'packages/sites/src/pages/EditPage.tsx': [1, STATE],
  'packages/ui/src/components/alert.tsx': [1, PRIMITIVE],
  'packages/ui/src/components/announcer.tsx': [2, 'the two central regions themselves'],
  'packages/ui/src/components/dismissable-banner.tsx': [1, PRIMITIVE],
  'packages/ui/src/components/spinner.tsx': [1, PRIMITIVE],
  'packages/ui/src/components/status-banner.tsx': [1, PRIMITIVE],
  'packages/ui/src/components/tool-ui/approval-card/approval-card.tsx': [1, PRIMITIVE],
};

const TEST_FILE = /\.(vitest|test|spec)\.tsx$/;

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      out.push(...tsxFiles(full));
    } else if (entry.name.endsWith('.tsx') && !TEST_FILE.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function sourceRoots(): string[] {
  const packages = readdirSync(join(REPO_ROOT, 'packages'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => join(REPO_ROOT, 'packages', d.name, 'src'))
    .filter((dir) => {
      try {
        readdirSync(dir);
        return true;
      } catch {
        return false;
      }
    });
  return [join(REPO_ROOT, 'apps/web/src'), ...packages];
}

export function countLiveRegions(source: string): number {
  return source
    .split('\n')
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .reduce((sum, line) => sum + (line.match(LIVE_REGION)?.length ?? 0), 0);
}

describe('live regions', () => {
  it('counts JSX attributes and skips comments', () => {
    expect(countLiveRegions('<p role="status">x</p>')).toBe(1);
    expect(countLiveRegions(`<p role={error ? 'alert' : 'status'}>`)).toBe(1);
    expect(countLiveRegions('<div aria-live="polite" />')).toBe(1);
    expect(countLiveRegions(' * behaves like `role="status"`')).toBe(0);
    expect(countLiveRegions('// role="alert" used to sit here')).toBe(0);
  });

  it('exist only for persistent states; transient messages use the announcer', () => {
    const found: Record<string, number> = {};
    for (const root of sourceRoots()) {
      for (const file of tsxFiles(root)) {
        const hits = countLiveRegions(readFileSync(file, 'utf8'));
        if (hits > 0) found[relative(REPO_ROOT, file)] = hits;
      }
    }
    const expected = Object.fromEntries(
      Object.entries(PERSISTENT).map(([file, [hits]]) => [file, hits])
    );
    expect(found).toEqual(expected);
  });
});
