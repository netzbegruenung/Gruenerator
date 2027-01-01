import { templates, useCreateDocument, useDocsAdapter, type TemplateType } from '@gruenerator/docs';
import { instantiateUserTemplate, type UserTemplateSummary } from '@gruenerator/shared';
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { useBoardsTyped } from '../../hooks/useBoardsTyped';
import { getBoardTemplate } from '../boards/boardTemplates';
import { getPresentationTemplate } from '../presentations/presentationTemplates';
import { getSheetTemplate } from '../sheets/sheetTemplates';

/**
 * Creates an Office resource from one of its templates and opens it. Shared by
 * the Workplace's template gallery and the search of the Arbeiten tab. Needs a
 * `DocsProvider` above it (document navigation goes through the docs adapter).
 */
export function useOfficeTemplates() {
  const adapter = useDocsAdapter();
  const navigate = useNavigate();
  const createDocumentMutation = useCreateDocument();
  const { createBoard } = useBoardsTyped({ enabled: false });

  const selectDocTemplate = useCallback(
    async (templateType: TemplateType) => {
      try {
        const template = templates.find((t) => t.id === templateType);
        const newDoc = await createDocumentMutation.mutateAsync({
          title: template?.defaultTitle || 'Neues Dokument',
          documentSubtype: templateType,
        });
        adapter.navigateToDocument(newDoc.id);
      } catch (err) {
        console.error('Failed to create document:', err);
      }
    },
    [createDocumentMutation, adapter]
  );

  const selectSheetTemplate = useCallback(
    async (templateId: string) => {
      const template = getSheetTemplate(templateId);
      if (!template) return;
      try {
        const newDoc = await createDocumentMutation.mutateAsync({
          title: template.defaultTitle,
          documentSubtype: 'sheets',
        });
        // SPA navigation (not adapter.navigateToDocument, which reloads and
        // drops nav-state): the seed workbook rides `location.state` into the
        // Univer editor, which applies it on first open.
        void navigate(`/office/${newDoc.id}`, { state: { sheetTemplate: template.workbook } });
      } catch (err) {
        console.error('Failed to create sheet from template:', err);
      }
    },
    [createDocumentMutation, navigate]
  );

  const selectPresentationTemplate = useCallback(
    async (templateId: string) => {
      const template = getPresentationTemplate(templateId);
      if (!template) return;
      try {
        const newDoc = await createDocumentMutation.mutateAsync({
          title: template.defaultTitle,
          documentSubtype: 'presentations',
        });
        // SPA navigation carries the seed slides via nav-state into the editor.
        void navigate(`/office/${newDoc.id}`, { state: { presentationTemplate: template.slides } });
      } catch (err) {
        console.error('Failed to create presentation from template:', err);
      }
    },
    [createDocumentMutation, navigate]
  );

  const selectBoardTemplate = useCallback(
    (templateId: string) => {
      const template = getBoardTemplate(templateId);
      if (!template) return;
      createBoard.mutate(
        { title: template.defaultTitle, boardType: 'kanban' },
        {
          onSuccess: (board) =>
            navigate(`/boards/${board.id}`, {
              state: { generatedStructure: template.structure },
            }),
        }
      );
    },
    [createBoard, navigate]
  );

  const selectUserTemplate = useCallback(
    async (template: UserTemplateSummary) => {
      try {
        const result = await instantiateUserTemplate({
          templateId: template.id,
          title: template.title,
        });
        if (result.subtype === 'boards') void navigate(`/boards/${result.documentId}`);
        else adapter.navigateToDocument(result.documentId);
      } catch (err) {
        console.error('Failed to instantiate user template:', err);
      }
    },
    [adapter, navigate]
  );

  return {
    selectDocTemplate,
    selectSheetTemplate,
    selectPresentationTemplate,
    selectBoardTemplate,
    selectUserTemplate,
  };
}
