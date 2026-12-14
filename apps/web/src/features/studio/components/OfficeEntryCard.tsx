import { useDocsAdapter } from '@gruenerator/docs';
import { memo, type JSX } from 'react';

import { BoardCard } from '../../docs/BoardCard';
import { DocumentCard } from '../../docs/DocumentCard';

import type { OfficeEntry } from '../../media-library/hooks/useMediathek';

/**
 * A document, sheet, presentation or board in „Deine Inhalte": the Office's own
 * card with its preview, cut square so it sits in one grid with the media.
 */
export const OfficeEntryCard = memo(function OfficeEntryCard({
  entry,
  onDelete,
  onRename,
  onShare,
}: {
  entry: OfficeEntry;
  onDelete: (entry: OfficeEntry) => void;
  onRename: (entry: OfficeEntry) => void;
  onShare: (entry: OfficeEntry) => void;
}): JSX.Element {
  const adapter = useDocsAdapter();
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  if (entry.document_subtype === 'boards') {
    return (
      <BoardCard
        board={entry}
        previewClassName="aspect-square"
        onDelete={(_id, e) => {
          stop(e);
          onDelete(entry);
        }}
        onRename={(_board, e) => {
          stop(e);
          onRename(entry);
        }}
        onShare={(_board, e) => {
          stop(e);
          onShare(entry);
        }}
      />
    );
  }
  return (
    <DocumentCard
      doc={entry}
      adapter={adapter}
      previewClassName="aspect-square"
      onDelete={(_id, e) => {
        stop(e);
        onDelete(entry);
      }}
      onRename={(_doc, e) => {
        stop(e);
        onRename(entry);
      }}
      onShare={() => onShare(entry)}
    />
  );
});
