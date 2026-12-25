import path from 'node:path';

import nodeConfig from '@gruenerator/eslint-config/node';
import noServiceToRouteImport from '@gruenerator/eslint-config/rules/no-service-to-route-import';

/**
 * Services that still import from `routes/`, with the number of such imports.
 * Never add or raise an entry: move the shared module into `services/<domain>/`.
 * The rule also fails when a count is higher than needed, so the list can only shrink.
 */
const ROUTE_IMPORTS_LEFT = {
  'backgroundRuns/verifiedTurn.ts': 1,
  'boards/agentFlow/artifactGen.ts': 1,
  'boards/boardAgentWorker.ts': 2,
  'canvas/canvasRepository.ts': 4,
  'cleanup/temporaryThreadSweeper.ts': 1,
  'cleanup/uploadsCleanupService.ts': 2,
  'docs/CollaborativeDocumentService.ts': 2,
  'docs/DocGenerationService.ts': 1,
  'docs/collabSearchIndex.ts': 1,
  'document-services/DocumentProcessingService/reindex.ts': 2,
  'entityComments/commentTargets.ts': 1,
  'entityReactions/reactionTargets.ts': 1,
  'explainables/explainableImageWorker.ts': 1,
  'files/artifactToFile.ts': 3,
  'friends/friendSharepic.ts': 2,
  'friends/friendSharepicLog.ts': 1,
  'landtag/berlin/find.ts': 1,
  'linkPreview/docPreview.ts': 1,
  'linkPreview/resolvers.ts': 3,
  'media/thumbnailResolvers.ts': 1,
  'meetings/meetingBoards.ts': 1,
  'memory/memoryReview.ts': 2,
  'monitor/SummaryGraph.ts': 1,
  'notebook/NotebookQAService.ts': 1,
  'notebook/notebookSources.ts': 1,
  'notebook/wordpressSourceService.ts': 1,
  'pdf/PdfGenerationService.ts': 1,
  'pdfEditor/pdfDocumentRepository.ts': 1,
  'presentations/canvasDeckOverflow.ts': 1,
  'privacy/chatAttachments.ts': 1,
  'recipes/recipeMentionAccess.ts': 1,
  'recurringTasks/recurringTaskRunner.ts': 1,
  'recurringTasks/recurringTaskThread.ts': 3,
  'research/deepAgent/notebookTool.ts': 1,
  'research/suche/state.ts': 1,
  'research/suche/types.ts': 1,
  'sharepicCreator/saveWidgetSharepic.ts': 1,
  'sites/chatbot/botAnswer.ts': 3,
  'sites/siteChatScope.ts': 1,
  'sites/userSiteTrash.ts': 1,
  'skills/codeRecipes.ts': 1,
  'trash/trashRegistry.ts': 1,
  'user/textFormKind.ts': 1,
  'userAgents/agentConversion.ts': 1,
  'userAgents/agentDraftService.ts': 1,
  'videoProjects/videoProjectRepository.ts': 2,
  'voice/voicePort.ts': 10,
  'voice/voiceThread.ts': 4,
};

export default [
  ...nodeConfig,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['services/**/*.ts'],
    ignores: ['**/*.vitest.ts', '**/__fixtures__/**'],
    plugins: {
      api: { rules: { 'no-service-to-route-import': noServiceToRouteImport } },
    },
    rules: {
      'api/no-service-to-route-import': [
        'error',
        {
          servicesDir: path.join(import.meta.dirname, 'services'),
          routesDir: path.join(import.meta.dirname, 'routes'),
          allowed: ROUTE_IMPORTS_LEFT,
        },
      ],
    },
  },
  {
    ignores: [
      'dist/**',
      'uploads/**',
      'test/**',
      'tests/**',
      'scripts/**',
      'eslint.config.js',
      '**/test-*.ts',
    ],
  },
];
