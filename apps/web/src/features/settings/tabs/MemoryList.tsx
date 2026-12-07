/**
 * The rows of the person's memory with edit and delete in place — shared by
 * the settings tab (every entry) and the project page (that project's
 * entries, Projekt-Gedächtnis). Both read the same query, so an edit on one
 * surface shows on the other.
 */
import {
  MEMORY_TEXT_MAX_CHARS,
  type MemoryKind,
  type MemoryOrigin,
  type UserMemory,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { formatRelativeTime } from '@gruenerator/shared/utils';
import { Button, toast } from '@gruenerator/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, RefreshCw, Trash2, X } from 'lucide-react';
import { useState } from 'react';

import { SettingsList, SettingsListRow } from '../components/SettingsListRow';

export const memoriesQueryKey = (userId: string | undefined) => ['memories', userId];

export async function fetchMemories(): Promise<UserMemory[]> {
  const res = await getContractsClient().memory.list();
  if (res.status !== 200) throw new ApiError(res.status, res.body.message);
  return res.body.memories;
}

export const KIND_LABEL: Record<MemoryKind, string> = {
  anweisung: 'Anweisung',
  fakt: 'Fakt',
};

export const KIND_HINT: Record<MemoryKind, string> = {
  anweisung: 'Gilt bei jeder Antwort',
  fakt: 'Wird genutzt, wenn es zur Frage passt',
};

export const KINDS: MemoryKind[] = ['anweisung', 'fakt'];

/** Shown before the date; a memory saved from the chat needs no mark. */
const ORIGIN_LABEL: Record<MemoryOrigin, string | null> = {
  chat: null,
  manual: 'Manuell',
  auto: 'Automatisch',
  import: 'Importiert',
};

export const memoryTextareaClass =
  'w-full resize-none rounded-md border border-grey-500 bg-input-bg p-sm text-sm text-foreground placeholder:text-grey-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-grey-600';

interface MemoryListProps {
  memories: UserMemory[];
  queryKey: readonly unknown[];
  empty: string;
  /** Project names by id: a project entry's badge carries its project's name. */
  projectNames?: ReadonlyMap<string, string>;
}

export function MemoryList({ memories, queryKey, empty, projectNames }: MemoryListProps) {
  const queryClient = useQueryClient();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const updateMutation = useMutation({
    mutationFn: async ({ id, text }: { id: string; text: string }) => {
      const res = await getContractsClient().memory.update({ params: { id }, body: { text } });
      if (res.status !== 200) throw new ApiError(res.status, res.body.message);
      return res.body;
    },
    onSuccess: () => {
      setEditingId(null);
      setEditText('');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err: Error) => toast.error(err.message || 'Fehler beim Aktualisieren.'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await getContractsClient().memory.remove({ params: { id }, body: {} });
      if (res.status !== 200) throw new ApiError(res.status, res.body.message);
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<UserMemory[]>(queryKey);
      queryClient.setQueryData<UserMemory[]>(queryKey, (old) =>
        old ? old.filter((m) => m.id !== id) : []
      );
      setConfirmDeleteId(null);
      return { previous };
    },
    onError: (err: Error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast.error(err.message || 'Fehler beim Löschen.');
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey }),
  });

  function startEdit(memory: UserMemory) {
    setEditingId(memory.id);
    setEditText(memory.text);
  }

  function saveEdit(id: string) {
    if (!editText.trim()) return;
    updateMutation.mutate({ id, text: editText.trim() });
  }

  const badgeLabel = (memory: UserMemory): string => {
    const project = memory.groupId ? projectNames?.get(memory.groupId) : null;
    return project ? `${KIND_LABEL[memory.kind]} · ${project}` : KIND_LABEL[memory.kind];
  };

  return (
    <SettingsList isEmpty={memories.length === 0} empty={empty}>
      {memories.map((memory) =>
        editingId === memory.id ? (
          <li key={memory.id} className="flex flex-col gap-sm py-3">
            <textarea
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              aria-label="Erinnerung bearbeiten"
              className={memoryTextareaClass}
              rows={2}
              maxLength={MEMORY_TEXT_MAX_CHARS}
            />
            <div className="flex gap-1">
              <Button
                size="xs"
                onClick={() => saveEdit(memory.id)}
                disabled={updateMutation.isPending || !editText.trim()}
              >
                {updateMutation.isPending ? (
                  <RefreshCw className="size-3 animate-spin" />
                ) : (
                  <Check className="size-3" />
                )}
                Speichern
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setEditingId(null);
                  setEditText('');
                }}
              >
                <X className="size-3" />
                Abbrechen
              </Button>
            </div>
          </li>
        ) : (
          <SettingsListRow
            key={memory.id}
            mark={KIND_LABEL[memory.kind].charAt(0)}
            name={memory.text}
            wrapName
            badge={{
              label: badgeLabel(memory),
              tone: memory.kind === 'anweisung' ? 'primary' : 'neutral',
            }}
            meta={`${ORIGIN_LABEL[memory.origin] ? `${ORIGIN_LABEL[memory.origin]} · ` : ''}${formatRelativeTime(memory.updated_at)}`}
            actions={
              confirmDeleteId === memory.id ? (
                <>
                  <Button
                    variant="destructive"
                    size="xs"
                    onClick={() => deleteMutation.mutate(memory.id)}
                    disabled={deleteMutation.isPending && deleteMutation.variables === memory.id}
                  >
                    {deleteMutation.isPending && deleteMutation.variables === memory.id ? (
                      <RefreshCw className="size-3 animate-spin" />
                    ) : (
                      'Ja'
                    )}
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => setConfirmDeleteId(null)}>
                    Nein
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="shrink-0 text-grey-500 hover:text-foreground"
                    onClick={() => startEdit(memory)}
                    aria-label="Erinnerung bearbeiten"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="shrink-0 text-grey-500 hover:text-red-500"
                    onClick={() => setConfirmDeleteId(memory.id)}
                    aria-label="Erinnerung löschen"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </>
              )
            }
          />
        )
      )}
    </SettingsList>
  );
}
