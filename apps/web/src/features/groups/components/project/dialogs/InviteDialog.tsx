import { useRegenerateJoinToken } from '@gruenerator/shared/groups';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useAnnouncement,
} from '@gruenerator/ui';
import { useState } from 'react';
import { HiOutlineLink, HiX } from 'react-icons/hi';

import { useInviteToGroup } from '../../../hooks/useGroups';
import { useProject } from '../ProjectContext';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface InviteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Ohne Token gibt es keinen Einladungslink zum Kopieren. */
  joinToken: string | undefined;
  joinLinkCopied: boolean;
  onCopyJoinLink: () => void;
}

/**
 * „Per E-Mail einladen". Startet bei jedem Öffnen leer: die Seite gibt ihm
 * dafür einen neuen `key`.
 */
export function InviteDialog({
  open,
  onOpenChange,
  joinToken,
  joinLinkCopied,
  onCopyJoinLink,
}: InviteDialogProps) {
  const { groupId, onSuccessMessage, onErrorMessage } = useProject();
  const inviteToGroup = useInviteToGroup();
  const regenerateJoinToken = useRegenerateJoinToken(groupId);
  const [emails, setEmails] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  // Erster Klick fragt nach, zweiter erneuert: der alte Link wird ungültig.
  const [confirmRenew, setConfirmRenew] = useState(false);
  useAnnouncement(
    confirmRenew ? 'Der bisherige Link wird ungültig, auch in schon verschickten Einladungen.' : '',
    'polite'
  );

  const renewJoinLink = () =>
    regenerateJoinToken.mutate(undefined, {
      onSuccess: () => {
        setConfirmRenew(false);
        onSuccessMessage?.('Neuer Einladungslink erstellt');
      },
      onError: (err) =>
        onErrorMessage?.(err.message || 'Einladungslink konnte nicht erneuert werden.'),
    });

  const addEmail = () => {
    const value = draft.trim().toLowerCase();
    if (!value) return;
    if (!EMAIL_RE.test(value)) {
      setError('Ungültige E-Mail-Adresse.');
      return;
    }
    setEmails((prev) => (prev.includes(value) ? prev : [...prev, value]));
    setDraft('');
    setError('');
  };

  const submit = () => {
    const pending = draft.trim().toLowerCase();
    const all =
      pending && EMAIL_RE.test(pending) && !emails.includes(pending)
        ? [...emails, pending]
        : emails;
    if (all.length === 0) return;
    inviteToGroup.mutate(
      { groupId, emails: all },
      {
        onSuccess: (res) => {
          onOpenChange(false);
          onSuccessMessage?.(
            `${res.sent} Einladung${res.sent === 1 ? '' : 'en'} versendet.` +
              (res.failed.length ? ` ${res.failed.length} fehlgeschlagen.` : '')
          );
        },
        onError: (err) =>
          onErrorMessage?.(
            (err as Error)?.message || 'Einladungen konnten nicht versendet werden.'
          ),
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[28rem]">
        <DialogHeader>
          <DialogTitle>Einladen</DialogTitle>
          <DialogDescription>
            Eingeladene erhalten eine E-Mail mit einem Beitrittslink zu diesem Projekt.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-xs">
          <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-grey-300 dark:border-grey-600 bg-background px-sm py-xs focus-within:ring-2 focus-within:ring-primary-500/20 focus-within:border-primary-500">
            {emails.map((email) => (
              <span
                key={email}
                className="inline-flex items-center gap-1 rounded-full bg-primary-100 px-2 py-0.5 text-xs text-primary-800 dark:bg-primary-900/40 dark:text-primary-200"
              >
                {email}
                <button
                  type="button"
                  onClick={() => setEmails((prev) => prev.filter((e) => e !== email))}
                  aria-label={`${email} entfernen`}
                  className="rounded-full p-0.5 hover:bg-primary-500/20"
                >
                  <HiX className="size-3" />
                </button>
              </span>
            ))}
            <input
              type="email"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addEmail();
                }
              }}
              onBlur={addEmail}
              className="min-w-[8rem] flex-1 bg-transparent py-0.5 text-sm focus:outline-none"
              placeholder={emails.length === 0 ? 'name@beispiel.de' : ''}
            />
          </div>
          {error ? (
            <span className="text-xs text-red-600 dark:text-red-400">{error}</span>
          ) : (
            <span className="text-xs text-grey-500">Mit Enter oder Komma hinzufügen.</span>
          )}
        </div>
        {joinToken && (
          <div className="flex flex-col items-start gap-xs">
            <div className="flex flex-wrap gap-xs">
              <Button variant="outline" onClick={onCopyJoinLink}>
                <HiOutlineLink aria-hidden />
                {joinLinkCopied ? 'Kopiert!' : 'Einladungslink kopieren'}
              </Button>
              {confirmRenew ? (
                <>
                  <Button
                    variant="outline"
                    onClick={renewJoinLink}
                    disabled={regenerateJoinToken.isPending}
                  >
                    {regenerateJoinToken.isPending ? 'Wird erneuert...' : 'Erneuern'}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmRenew(false)}>
                    Abbrechen
                  </Button>
                </>
              ) : (
                <Button variant="ghost" onClick={() => setConfirmRenew(true)}>
                  Link erneuern
                </Button>
              )}
            </div>
            {confirmRenew && (
              <span className="text-xs text-grey-500">
                Der bisherige Link wird ungültig, auch in schon verschickten Einladungen.
              </span>
            )}
          </div>
        )}
        <DialogFooter className="gap-xs">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            onClick={submit}
            disabled={inviteToGroup.isPending || (emails.length === 0 && !draft.trim())}
          >
            {inviteToGroup.isPending ? 'Wird gesendet...' : 'Einladen'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
