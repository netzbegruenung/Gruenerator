import { useDocAIReviewState, acceptDocumentAI, rejectDocumentAI } from '@gruenerator/docs';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';
import { PiSparkle, PiSpinner } from 'react-icons/pi';

import type { BlockNoteEditor } from '@blocknote/core';

/**
 * Floating review bar for chat-triggered AI suggestions. Chat edits apply diff marks without ever
 * opening BlockNote's AI popover (the popover would lock the editor and anchor
 * to a block the edit may delete), so this bar hosts Accept/Reject instead.
 * Hidden while the popover is open (toolbar/slash-menu AI reviews itself).
 */
export function DocAiReviewBar({
  documentId,
  editor,
}: {
  documentId: string;
  editor: BlockNoteEditor | null;
}) {
  const { isPendingReview, isStreaming } = useDocAIReviewState(editor, documentId);
  const [busy, setBusy] = useState(false);
  useAnnouncement(!isPendingReview ? '' : isStreaming ? 'KI schreibt …' : 'KI-Vorschlag bereit');

  if (!isPendingReview) return null;

  const handleAccept = () => {
    setBusy(true);
    try {
      const result = acceptDocumentAI(documentId);
      if (result === 'not-broadcast') {
        void import('sonner').then(({ toast }) =>
          toast.error(
            'Änderung übernommen, aber nicht an Mitarbeitende übertragen. Bitte Verbindung prüfen und das Dokument neu laden.'
          )
        );
      } else if (result === 'no-extension') {
        void import('sonner').then(({ toast }) =>
          toast.error('Übernehmen fehlgeschlagen — der Editor ist nicht bereit.')
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReject = () => {
    rejectDocumentAI(documentId);
  };

  const disabled = isStreaming || busy;

  return (
    <div className="flex w-full max-w-[720px] min-h-[60px] items-center gap-2 rounded-[30px] border border-black/10 dark:border-white/10 bg-background dark:bg-grey-900 p-2 shadow-[0_6px_16px_rgba(0,0,0,0.12)] max-sm:flex-wrap">
      <span className="flex flex-1 min-w-0 items-center gap-2 pl-3 text-base font-bold text-foreground-heading">
        {isStreaming ? (
          <>
            <PiSpinner
              size={18}
              className="animate-spin text-secondary-600 dark:text-secondary-400"
            />
            KI schreibt …
          </>
        ) : (
          <>
            <PiSparkle size={18} className="text-secondary-600 dark:text-secondary-400" />
            KI-Vorschlag
          </>
        )}
      </span>
      <Button
        variant="brand-ghost"
        onClick={handleReject}
        disabled={disabled}
        aria-label="KI-Vorschlag verwerfen"
      >
        Verwerfen
      </Button>
      <Button
        variant="brand"
        onClick={handleAccept}
        disabled={disabled}
        aria-label="KI-Vorschlag übernehmen"
      >
        Übernehmen
      </Button>
    </div>
  );
}
