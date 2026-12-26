/** The project's title as the page heading, renamed in place. */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { announce, Button, FieldError, Input } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Pencil } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { useProjectStore } from './useProjectStore';
import { renameProject } from './videoAiApi';

const MAX_TITLE_CHARS = 120;

export function ProjectTitle({ project }: { project: VideoAiProjectDto }) {
  const id = useId();
  const { store, refetch } = useProjectStore(project);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const close = () => {
    setDraft(null);
    setError(null);
  };
  const rename = useMutation({
    mutationFn: (title: string) => renameProject(project.id, title),
    onSuccess: (next) => {
      store(next);
      void refetch();
      announce('Titel gespeichert.');
      close();
    },
    onError: (e) => setError(e.message),
  });

  if (!editing) {
    return (
      <div className="mt-xs flex items-start gap-xs">
        <h1 className="min-w-0 text-2xl font-semibold text-foreground-heading [overflow-wrap:anywhere]">
          {project.title}
        </h1>
        <Button
          ref={pencil}
          variant="ghost"
          size="icon-sm"
          className="touch-target"
          aria-label="Titel ändern"
          onClick={() => setDraft(project.title)}
        >
          <Pencil aria-hidden />
        </Button>
      </div>
    );
  }

  const save = () => {
    if (rename.isPending) return;
    const title = draft.trim();
    if (title.length === 0) {
      setError('Gib dem KI-Schnitt einen Titel.');
      input.current?.focus();
    } else if (title === project.title) {
      close();
    } else {
      setError(null);
      rename.mutate(title);
    }
  };
  return (
    <>
      <h1 className="sr-only">{project.title}</h1>
      <form
        className="mt-xs"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor={`${id}-title`} className="sr-only">
          Titel
        </label>
        <div className="flex flex-wrap items-center gap-xs">
          <Input
            ref={input}
            id={`${id}-title`}
            value={draft}
            maxLength={MAX_TITLE_CHARS}
            className="min-w-0 flex-[1_1_16rem]"
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : `${id}-error`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !rename.isPending) close();
            }}
          />
          <Button type="submit" variant="outline" aria-disabled={rename.isPending}>
            {rename.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Speichern
          </Button>
          <Button type="button" variant="ghost" onClick={close} disabled={rename.isPending}>
            Abbrechen
          </Button>
        </div>
        <FieldError id={`${id}-error`}>{error}</FieldError>
      </form>
    </>
  );
}
