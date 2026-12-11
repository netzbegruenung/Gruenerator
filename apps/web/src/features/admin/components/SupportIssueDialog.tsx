import {
  SUPPORT_ISSUE_AREAS,
  type SupportGithubIssue,
  type SupportIssueArea,
  type SupportIssueDraft,
  type SupportIssueKind,
} from '@gruenerator/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Textarea,
  toast,
} from '@gruenerator/ui';
import { CircleDot, ExternalLink, Loader2 } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent, type JSX } from 'react';

import { useAdminCreateIssue, useAdminIssueDraft } from '../../support/supportQueries';

const KIND_LABELS: Record<SupportIssueKind, string> = {
  bug: 'Fehler',
  feature: 'Wunsch',
  question: 'Frage',
  no_issue: 'Kein Issue nötig',
};

const selectClass =
  'h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground';

interface Props {
  threadId: string;
  githubIssue: SupportGithubIssue | null;
  /** A GitHub token is configured on the server. */
  enabled: boolean;
}

/**
 * Thread header control: links the issue made from this thread, or opens the
 * dialog that drafts one (anonymised, English) for the admin to edit and send.
 * Nothing reaches the public repo before „Issue anlegen“.
 */
export function SupportIssueControl({ threadId, githubIssue, enabled }: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const hintId = useId();

  if (githubIssue) {
    return (
      <a
        href={githubIssue.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground no-underline hover:bg-hover-alt"
      >
        <CircleDot className="size-3.5" aria-hidden />
        {`Issue #${githubIssue.number}`}
      </a>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={!enabled}
        aria-describedby={enabled ? undefined : hintId}
        onClick={() => setOpen(true)}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-hover-alt disabled:opacity-50"
      >
        <CircleDot className="size-3.5" aria-hidden />
        Issue-Entwurf
      </button>
      {!enabled && (
        <span id={hintId} hidden>
          GitHub-Anbindung nicht eingerichtet
        </span>
      )}
      {open && <IssueDialog threadId={threadId} onClose={() => setOpen(false)} />}
    </>
  );
}

function IssueDialog({ threadId, onClose }: { threadId: string; onClose: () => void }) {
  const draft = useAdminIssueDraft(threadId);
  const requestDraft = draft.mutate;
  useEffect(() => {
    requestDraft();
  }, [requestDraft]);

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>GitHub-Issue aus diesem Anliegen</DialogTitle>
        <DialogDescription>
          Der Entwurf ist anonymisiert und auf Englisch. Das Repo ist öffentlich: bitte vor dem
          Anlegen prüfen, dass keine persönlichen Angaben darin stehen.
        </DialogDescription>

        {draft.isPending && (
          <div className="flex items-center gap-2 py-8 text-sm text-foreground-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Entwurf wird erstellt…
          </div>
        )}

        {draft.isError && (
          <div className="flex flex-col items-start gap-2 py-4 text-sm">
            <p className="m-0" role="alert">
              {draft.error instanceof Error
                ? draft.error.message
                : 'Der Entwurf konnte nicht erstellt werden.'}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => requestDraft()}>
              Erneut versuchen
            </Button>
          </div>
        )}

        {draft.data && <DraftForm threadId={threadId} draft={draft.data} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function DraftForm({
  threadId,
  draft,
  onClose,
}: {
  threadId: string;
  draft: SupportIssueDraft;
  onClose: () => void;
}) {
  const create = useAdminCreateIssue(threadId);
  const [kind, setKind] = useState<SupportIssueKind>(draft.kind);
  const [area, setArea] = useState<SupportIssueArea>(draft.area);
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const [error, setError] = useState<string | null>(null);
  const ids = { kind: useId(), area: useId(), title: useId(), body: useId(), error: useId() };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const issue = await create.mutateAsync({ kind, area, title, body });
      toast.success(`Issue #${issue.number} angelegt`, {
        action: { label: 'Öffnen', onClick: () => window.open(issue.url, '_blank', 'noopener') },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Issue konnte nicht angelegt werden.');
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
      {draft.kind === 'no_issue' && draft.reason && (
        <p className="m-0 rounded-md bg-hover-alt px-3 py-2 text-sm">
          {`Laut Entwurf ist kein Issue nötig: ${draft.reason}`}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={ids.kind}>Art</Label>
          <select
            id={ids.kind}
            value={kind}
            onChange={(e) => setKind(e.target.value as SupportIssueKind)}
            className={selectClass}
          >
            {(Object.keys(KIND_LABELS) as SupportIssueKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={ids.area}>Bereich</Label>
          <select
            id={ids.area}
            value={area}
            onChange={(e) => setArea(e.target.value as SupportIssueArea)}
            className={selectClass}
          >
            {SUPPORT_ISSUE_AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.title}>Titel</Label>
        <Input
          id={ids.title}
          value={title}
          maxLength={200}
          required
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.body}>Text</Label>
        <Textarea
          id={ids.body}
          value={body}
          rows={14}
          required
          onChange={(e) => setBody(e.target.value)}
          className="font-mono text-xs"
        />
      </div>
      <FieldError id={ids.error} className="m-0 text-sm text-red-700 dark:text-red-300">
        {error}
      </FieldError>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button type="submit" disabled={create.isPending || !title.trim() || !body.trim()}>
          {create.isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <ExternalLink className="size-4" aria-hidden />
          )}
          Issue anlegen
        </Button>
      </div>
    </form>
  );
}
