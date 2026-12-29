/**
 * Deleting a document that is a blog article is refused: the server's sentence, and for the
 * owner of a draft the way out, „Artikel löschen“.
 */
import { lazyWithRetry } from '@gruenerator/docs/utils/lazyWithRetry';
import { blogPanelRef, usePostOfDocument } from '@gruenerator/sites/blog/usePostOfDocument';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@gruenerator/ui';
import { Suspense } from 'react';

import type { LinkedArticleError } from '@gruenerator/shared/media-library';

// The delete button lives with the article; nothing of Websites loads until a refusal.
const DeleteDraftArticle = lazyWithRetry(() =>
  import('@gruenerator/sites/blog/BlogPanel').then((m) => ({ default: m.DeleteDraftArticle }))
);

export function LinkedArticleDialog({
  refusal,
  onClose,
}: {
  refusal: LinkedArticleError;
  onClose: () => void;
}) {
  const { data } = usePostOfDocument(refusal.documentId);
  // Only the owner gets this refusal, whatever access to Websites they have.
  const postRef = blogPanelRef(data, { canSeeSites: false, ownsDocument: true });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nicht gelöscht</DialogTitle>
          <DialogDescription>{refusal.message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Schließen
          </Button>
          {postRef && (
            <Suspense fallback={null}>
              <DeleteDraftArticle
                documentId={refusal.documentId}
                postRef={postRef}
                onDeleted={onClose}
              />
            </Suspense>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
