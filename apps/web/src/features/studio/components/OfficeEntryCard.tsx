import { useDocsAdapter } from '@gruenerator/docs';
import { DropdownMenuItem } from '@gruenerator/ui';
import { memo, type JSX } from 'react';
import { FaFilePdf, FaFileWord } from 'react-icons/fa';

import { BoardCard } from '../../docs/BoardCard';
import { DocumentCard } from '../../docs/DocumentCard';

import type { OfficeEntry } from '../../media-library/hooks/useMediathek';

/** What a text document is downloaded as from its card. */
export type OfficeDownloadFormat = 'docx' | 'pdf';

// Sheets, presentations, PDFs and decks open in their own editors, none of which
// takes the export order; everything else opens in the text editor that does.
const NON_TEXT_SUBTYPES = new Set(['sheets', 'presentations', 'pdf', 'canvas', 'boards', 'video']);
const isTextDocument = (entry: OfficeEntry) => !NON_TEXT_SUBTYPES.has(entry.document_subtype);

/**
 * A document, sheet, presentation or board in „Deine Inhalte": the Office's own
 * card with its preview, cut square so it sits in one grid with the media.
 */
export const OfficeEntryCard = memo(function OfficeEntryCard({
  entry,
  onDelete,
  onRename,
  onShare,
  onDownload,
  onDuplicateBoard,
}: {
  entry: OfficeEntry;
  onDelete: (entry: OfficeEntry) => void;
  onRename: (entry: OfficeEntry) => void;
  onShare: (entry: OfficeEntry) => void;
  onDownload: (entry: OfficeEntry, format: OfficeDownloadFormat) => void;
  onDuplicateBoard: (entry: OfficeEntry) => void;
}): JSX.Element {
  const adapter = useDocsAdapter();
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  // Only the owner can move it to the Papierkorb; a shared one would answer 403.
  const canDelete = entry.access_type === 'owner';
  const handleDelete = (_id: string, e: React.MouseEvent) => {
    stop(e);
    onDelete(entry);
  };

  if (entry.document_subtype === 'boards') {
    return (
      <BoardCard
        board={entry}
        previewClassName="aspect-square"
        {...(canDelete ? { onDelete: handleDelete } : {})}
        onRename={(_board, e) => {
          stop(e);
          onRename(entry);
        }}
        onShare={(_board, e) => {
          stop(e);
          onShare(entry);
        }}
        onDuplicate={(_board, e) => {
          stop(e);
          onDuplicateBoard(entry);
        }}
      />
    );
  }
  return (
    <DocumentCard
      doc={entry}
      adapter={adapter}
      previewClassName="aspect-square"
      {...(canDelete ? { onDelete: handleDelete } : {})}
      onRename={(_doc, e) => {
        stop(e);
        onRename(entry);
      }}
      onShare={() => onShare(entry)}
      {...(isTextDocument(entry)
        ? {
            downloads: (
              <>
                <DropdownMenuItem onClick={() => onDownload(entry, 'docx')}>
                  <FaFileWord size={14} />
                  Als Word herunterladen
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onDownload(entry, 'pdf')}>
                  <FaFilePdf size={14} />
                  Als PDF herunterladen
                </DropdownMenuItem>
              </>
            ),
          }
        : {})}
    />
  );
});
