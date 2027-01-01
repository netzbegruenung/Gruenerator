import { ShareDialogBody } from '@gruenerator/docs';
import { saveCollaborativeDocAsTemplate } from '@gruenerator/shared';
import { memo } from 'react';

import { getPublicAppOrigin } from '../../../../../utils/platform';
import { useBoardSharing } from '../../../hooks/useBoardSharing';

interface ShareSectionProps {
  boardId: string;
}

/**
 * Sharing, permissions and save-as-template for the board settings dialog.
 * Composed from the shared collab-share components; driven by
 * {@link useBoardSharing}.
 */
export const ShareSection = memo(function ShareSection({ boardId }: ShareSectionProps) {
  const sharing = useBoardSharing(boardId);

  const isPublicOrAuth =
    sharing.shareSettings?.share_mode && sharing.shareSettings.share_mode !== 'private';
  const shareUrl = isPublicOrAuth
    ? `${getPublicAppOrigin()}/boards/public/${boardId}`
    : `${getPublicAppOrigin()}/boards/${boardId}`;

  return (
    <section className="flex w-full max-w-[42rem] min-w-0 flex-col gap-md">
      <ShareDialogBody
        sharing={sharing}
        shareUrl={shareUrl}
        onSaveAsTemplate={async (title) => {
          await saveCollaborativeDocAsTemplate({
            documentId: boardId,
            title,
            isPrivate: true,
          });
        }}
      />
    </section>
  );
});
