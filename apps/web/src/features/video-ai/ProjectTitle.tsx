/** The project's title as the page heading, renamed in place: Enter saves, Escape does not. */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { announce, cn, Input } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { iconButton } from './cut/styles';
import { useProjectStore } from './useProjectStore';
import { renameProject } from './videoAiApi';

const MAX_TITLE_CHARS = 120;

export function ProjectTitle({
  project,
  compact = false,
}: {
  project: VideoAiProjectDto;
  compact?: boolean;
}) {
  const { store, refetch } = useProjectStore(project);
  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft !== null;
  const input = useRef<HTMLInputElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // Into the field when it opens, back to the pencil when it closes.
  useEffect(() => {
    if (editing) {
      // Both: `select()` alone does not move the focus in every browser.
      input.current?.focus();
      input.current?.select();
    } else if (wasEditing.current) pencil.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const rename = useMutation({
    mutationFn: (title: string) => renameProject(project.id, title),
    onSuccess: (next) => {
      store(next);
      void refetch();
      announce('Titel gespeichert.');
      setDraft(null);
    },
    onError: (error) => toast.error(error.message),
  });
  const save = () => {
    const title = draft?.trim() ?? '';
    if (rename.isPending) return;
    if (title === '' || title === project.title) setDraft(null);
    else rename.mutate(title);
  };

  return (
    <div className={cn('flex min-w-0 items-center gap-1', compact && 'flex-1')}>
      <h1
        className={cn(
          'm-0 min-w-0 truncate font-semibold',
          compact ? 'flex-1 text-center text-[17px]' : 'text-[19px]',
          editing && 'sr-only'
        )}
      >
        {project.title}
      </h1>
      {editing ? (
        <Input
          ref={input}
          aria-label="Titel"
          value={draft}
          maxLength={MAX_TITLE_CHARS}
          readOnly={rename.isPending}
          aria-invalid={rename.isError}
          className="h-10 min-w-0 flex-[1_1_16rem]"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            else if (e.key === 'Escape') setDraft(null);
          }}
        />
      ) : (
        <button
          ref={pencil}
          type="button"
          className={iconButton}
          aria-label="Umbenennen"
          onClick={() => setDraft(project.title)}
        >
          <Pencil className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
