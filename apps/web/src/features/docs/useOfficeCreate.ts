import { type BoardType } from '@gruenerator/contracts';
import { templates, useCreateDocument, useDocsAdapter } from '@gruenerator/docs';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { IS_GRUENERATOR } from '../../config/product';
import { useBoardsTyped } from '../../hooks/useBoardsTyped';
import { useAuthStore } from '../../stores/authStore';

import { createSlideDeck } from './createSlideDeck';

/**
 * Creates an empty Office resource and opens its editor. Shared by the /office
 * hub and the „Neu erstellen" menu on the Arbeiten tab. Needs a `DocsProvider`
 * above it (document navigation goes through the docs adapter).
 */
export function useOfficeCreate() {
  const adapter = useDocsAdapter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const locale = useAuthStore((s) => s.locale);
  const createDocumentMutation = useCreateDocument();
  const { createBoard } = useBoardsTyped({ enabled: false });

  const createBlankDocument = useCallback(async () => {
    try {
      const title = templates.find((t) => t.id === 'blank')?.defaultTitle || 'Neues Dokument';
      const newDoc = await createDocumentMutation.mutateAsync({ title, documentSubtype: 'blank' });
      adapter.navigateToDocument(newDoc.id);
    } catch (err) {
      console.error('Failed to create document:', err);
    }
  }, [createDocumentMutation, adapter]);

  const createBlankSheet = useCallback(async () => {
    try {
      const newDoc = await createDocumentMutation.mutateAsync({
        title: 'Neue Tabelle',
        documentSubtype: 'sheets',
      });
      adapter.navigateToDocument(newDoc.id);
    } catch (err) {
      console.error('Failed to create sheet:', err);
    }
  }, [createDocumentMutation, adapter]);

  const createBlankPresentation = useCallback(async () => {
    try {
      if (!IS_GRUENERATOR) {
        const newDoc = await createDocumentMutation.mutateAsync({
          title: 'Neue Präsentation',
          documentSubtype: 'presentations',
        });
        adapter.navigateToDocument(newDoc.id);
        return;
      }
      // canvasQuery brings the canvas host data; loaded on the click so the
      // start page and /office do not ship it (#5891).
      const [deck, { seedCanvasQuery }] = await Promise.all([
        createSlideDeck(locale),
        import('../image-studio/canvasQuery'),
      ]);
      seedCanvasQuery(queryClient, deck);
      void navigate(`/studio/canvas/${deck.id}`);
    } catch (err) {
      console.error('Failed to create presentation:', err);
    }
  }, [locale, queryClient, navigate, createDocumentMutation, adapter]);

  const createBlankBoard = useCallback(
    (boardType: BoardType = 'kanban') => {
      createBoard.mutate(
        { title: boardType === 'whiteboard' ? 'Neues Whiteboard' : 'Neues Board', boardType },
        { onSuccess: (board) => navigate(`/boards/${board.id}`) }
      );
    },
    [createBoard, navigate]
  );

  return { createBlankDocument, createBlankSheet, createBlankPresentation, createBlankBoard };
}
