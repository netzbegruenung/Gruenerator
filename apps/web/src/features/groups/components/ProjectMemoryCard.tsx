import {
  MEMORY_PROJECT_MAX_ENTRIES,
  MEMORY_TEXT_MAX_CHARS,
  type MemoryKind,
  type UserMemory,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { Button, toast } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { PiBrain, PiPlus } from 'react-icons/pi';

import { ProjectCardHeader } from './ProjectCardHeader';

import SegmentedControl from '@/features/settings/components/SegmentedControl';
import {
  fetchMemories,
  KIND_HINT,
  KIND_LABEL,
  KINDS,
  memoriesQueryKey,
  MemoryList,
  memoryTextareaClass,
} from '@/features/settings/tabs/MemoryList';
import { useAuthStore } from '@/stores/authStore';

interface ProjectMemoryCardProps {
  groupId: string;
  /** Platz für das „⋮“-Menü im Kartenkopf. */
  headerMenu?: ReactNode;
}

/**
 * „Gedächtnis" (Projekt-Gedächtnis, #5944): was sich der Grünerator für die
 * Person NUR in diesem Projekt merkt. Persönlich — andere Mitglieder sehen
 * diese Einträge nicht, und sie gelten nur in den eigenen Chats des Projekts
 * (in einem Team-Chat in den Turns, die die Person selbst abschickt).
 * Dieselbe Liste wie in den Einstellungen, hier auf das Projekt gefiltert.
 */
export function ProjectMemoryCard({ groupId, headerMenu }: ProjectMemoryCardProps) {
  const userId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();
  const queryKey = memoriesQueryKey(userId);

  const { data: memories = [], isLoading } = useQuery<UserMemory[]>({
    queryKey,
    queryFn: fetchMemories,
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
  });
  const projectMemories = useMemo(
    () => memories.filter((m) => m.groupId === groupId),
    [memories, groupId]
  );

  const [showAddForm, setShowAddForm] = useState(false);
  const [newText, setNewText] = useState('');
  const [newKind, setNewKind] = useState<MemoryKind>('anweisung');

  const addMutation = useMutation({
    mutationFn: async ({ text, kind }: { text: string; kind: MemoryKind }) => {
      const res = await getContractsClient().memory.create({ body: { text, kind, groupId } });
      if (res.status !== 200) throw new ApiError(res.status, res.body.message);
      return res.body;
    },
    onSuccess: (body) => {
      setNewText('');
      setShowAddForm(false);
      if (body.duplicate) toast.info('Diese Erinnerung gab es schon.');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err: Error) => toast.error(err.message || 'Fehler beim Speichern.'),
  });

  if (!userId) return null;
  const full = projectMemories.length >= MEMORY_PROJECT_MAX_ENTRIES;

  return (
    <section
      aria-labelledby="projekt-gedaechtnis-titel"
      className="flex flex-col gap-xs rounded-[20px] bg-card px-md py-sm shadow-sm"
    >
      <ProjectCardHeader
        icon={PiBrain}
        title="Gedächtnis"
        titleId="projekt-gedaechtnis-titel"
        menu={headerMenu}
        actions={
          <Button
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            aria-label="Erinnerung hinzufügen"
            title="Erinnerung hinzufügen"
            aria-expanded={showAddForm}
            onClick={() => setShowAddForm(!showAddForm)}
            disabled={full}
          >
            <PiPlus aria-hidden />
          </Button>
        }
      />
      <p className="m-0 text-sm text-muted-foreground">
        Nur für dich und nur in Chats dieses Projekts.
      </p>

      {showAddForm && (
        <div className="flex flex-col gap-sm py-2">
          <textarea
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder={
              newKind === 'anweisung'
                ? 'z.B. „In diesem Projekt immer mit #KVKöln enden."'
                : 'z.B. „Die Kampagne läuft bis Ende März."'
            }
            aria-label="Neue Erinnerung für dieses Projekt"
            className={memoryTextareaClass}
            rows={2}
            maxLength={MEMORY_TEXT_MAX_CHARS}
            disabled={addMutation.isPending}
          />
          <div className="flex flex-wrap items-center gap-sm">
            <SegmentedControl
              aria-label="Art der Erinnerung"
              value={newKind}
              onChange={setNewKind}
              options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k], title: KIND_HINT[k] }))}
            />
            <div className="flex-1" />
            <Button
              size="sm"
              onClick={() => addMutation.mutate({ text: newText.trim(), kind: newKind })}
              disabled={addMutation.isPending || !newText.trim()}
            >
              {addMutation.isPending ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              Speichern
            </Button>
          </div>
        </div>
      )}

      {!isLoading && (
        <MemoryList
          memories={projectMemories}
          queryKey={queryKey}
          empty='Noch nichts. Sag im Projekt-Chat „merk dir …" — oder trag hier etwas ein.'
        />
      )}
    </section>
  );
}
