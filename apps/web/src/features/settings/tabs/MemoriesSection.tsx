/**
 * Erinnerungen — what the person asked the Grünerator to keep, and the switch
 * that turns the whole thing off.
 *
 * A row exists because the person said "merk dir …" in a chat (origin
 * `chat`), typed it in below (`manual`), imported it from another assistant
 * or an own export (`import`), or — unless „Von selbst merken" is switched off —
 * because the automatic review kept it (`auto`, filter „Automatisch").
 * Two kinds: an Anweisung is followed on every answer, a Fakt is used when it
 * fits the question. Search and the kind filter are client-side — the list is
 * capped at 60 rows server-side, a round trip would be slower than a filter.
 * Project entries (Projekt-Gedächtnis) are listed too, with the project's
 * name on their badge; they are added on the project page.
 */
import { MEMORY_TEXT_MAX_CHARS, type MemoryKind, type UserMemory } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useUserGroups } from '@gruenerator/shared/groups';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Switch,
  toast,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Trash2, Plus, RefreshCw, Search, Download, Copy, Upload } from 'lucide-react';
import { memo, useState, useMemo } from 'react';

import { downloadBlob } from '../../../utils/downloadFile';
import SegmentedControl from '../components/SegmentedControl';
import SettingsRow from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import { SettingsCardsSkeleton } from '../components/SettingsSkeleton';

import MemoryImportDialog from './MemoryImportDialog';
import {
  fetchMemories,
  KIND_HINT,
  KIND_LABEL,
  KINDS,
  memoriesQueryKey,
  MemoryList,
  memoryTextareaClass,
} from './MemoryList';

import type React from 'react';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '@/config/product';
import { QUERY_KEYS, useProfile } from '@/features/profile/hooks/useProfileData';
import { profileApiService, type Profile } from '@/features/profile/services/profileApiService';
import { useAuthStore } from '@/stores/authStore';

export const prefetch = (queryClient: QueryClient) => {
  const userId = useAuthStore.getState().user?.id;
  if (!userId) return;
  void queryClient.prefetchQuery({
    queryKey: memoriesQueryKey(userId),
    queryFn: fetchMemories,
    staleTime: 5 * 60 * 1000,
  });
};

const KIND_HEADING: Record<MemoryKind, string> = {
  anweisung: 'Anweisungen',
  fakt: 'Fakten',
};

/** Markdown list grouped by kind — to paste into another assistant or a note. */
function memoriesAsText(memories: readonly UserMemory[]): string {
  return KINDS.flatMap((kind) => {
    const lines = memories.filter((m) => m.kind === kind).map((m) => `- ${m.text}`);
    return lines.length ? [`## ${KIND_HEADING[kind]}\n\n${lines.join('\n')}`] : [];
  }).join('\n\n');
}

type MemoryFilter = MemoryKind | 'alle' | 'auto';

const FILTER_OPTIONS: Array<{ value: MemoryFilter; label: string }> = [
  { value: 'alle', label: 'Alle' },
  ...KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] })),
  { value: 'auto', label: 'Automatisch' },
];

function ManageRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3.5">
      <div className="min-w-0 flex-1 basis-44">
        <p className="m-0 text-sm font-medium text-foreground">{title}</p>
        <p className="m-0 mt-0.5 text-xs text-grey-500 dark:text-grey-400">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default memo(function MemoriesSection() {
  const user = useAuthStore((s) => s.user);
  const userId = user?.id;
  const queryClient = useQueryClient();
  const queryKey = memoriesQueryKey(userId);

  const { data: profileData } = useProfile(userId);
  const profile = profileData as Profile | undefined;
  const memoryEnabled = profile?.memory_enabled ?? true;
  const memoryAutoEnabled = profile?.memory_auto_enabled ?? true;

  const {
    data: memories = [],
    isLoading,
    error: queryError,
  } = useQuery<UserMemory[]>({
    queryKey,
    queryFn: fetchMemories,
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [newText, setNewText] = useState('');
  const [newKind, setNewKind] = useState<MemoryKind>('fakt');
  const [showDeleteAllDialog, setShowDeleteAllDialog] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState<MemoryFilter>('alle');

  // Project names only when there is a project entry to label.
  const hasProjectEntries = memories.some((m) => m.groupId);
  const { data: groups } = useUserGroups({ enabled: hasProjectEntries });
  const projectNames = useMemo(() => new Map((groups ?? []).map((g) => [g.id, g.name])), [groups]);
  // The import writes to the general scope and counts against its caps.
  const generalMemories = useMemo(() => memories.filter((m) => !m.groupId), [memories]);

  const filteredMemories = useMemo(() => {
    let result = memories;
    if (filterKind === 'auto') result = result.filter((m) => m.origin === 'auto');
    else if (filterKind !== 'alle') result = result.filter((m) => m.kind === filterKind);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((m) => m.text.toLowerCase().includes(q));
    }
    return result;
  }, [memories, filterKind, searchQuery]);

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => profileApiService.updateProfile({ memory_enabled: enabled }),
    onSuccess: (updated: Profile) => {
      queryClient.setQueryData(QUERY_KEYS.profile(userId), (old: Profile | undefined) => ({
        ...old,
        ...updated,
      }));
    },
    onError: () => toast.error('Der Schalter konnte nicht gespeichert werden.'),
  });

  const autoToggleMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      profileApiService.updateProfile({ memory_auto_enabled: enabled }),
    onSuccess: (updated: Profile) => {
      queryClient.setQueryData(QUERY_KEYS.profile(userId), (old: Profile | undefined) => ({
        ...old,
        ...updated,
      }));
    },
    onError: () => toast.error('Der Schalter konnte nicht gespeichert werden.'),
  });

  const addMutation = useMutation({
    mutationFn: async ({ text, kind }: { text: string; kind: MemoryKind }) => {
      const res = await getContractsClient().memory.create({ body: { text, kind } });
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

  const deleteAllMutation = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().memory.removeAll({ body: {} });
      if (res.status !== 200) throw new ApiError(res.status, res.body.message);
    },
    onSuccess: () => {
      queryClient.setQueryData<UserMemory[]>(queryKey, []);
      setShowDeleteAllDialog(false);
    },
    onError: (err: Error) => toast.error(err.message || 'Fehler beim Löschen aller Erinnerungen.'),
    onSettled: () => void queryClient.invalidateQueries({ queryKey }),
  });

  async function handleExport() {
    try {
      const res = await getContractsClient().memory.export();
      if (res.status !== 200) throw new ApiError(res.status, res.body.message);
      const blob = new Blob([JSON.stringify(res.body, null, 2)], { type: 'application/json' });
      await downloadBlob(blob, `gruenerator-erinnerungen-${res.body.exportedAt.slice(0, 10)}.json`);
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : null) ?? 'Export fehlgeschlagen.');
    }
  }

  async function handleCopyText() {
    try {
      await navigator.clipboard.writeText(memoriesAsText(memories));
      toast.success('Erinnerungen kopiert.');
    } catch {
      toast.error('Kopieren fehlgeschlagen.');
    }
  }

  if (!userId) return null;

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title="Gedächtnis">
        <SettingsRow id="erinnerungen.gedaechtnis">
          <Switch
            checked={memoryEnabled}
            onCheckedChange={(checked) => toggleMutation.mutate(checked)}
            disabled={toggleMutation.isPending || !profile}
            aria-label="Gedächtnis einschalten"
          />
        </SettingsRow>
        <SettingsRow id="erinnerungen.von_selbst_merken">
          <Switch
            checked={memoryEnabled && memoryAutoEnabled}
            onCheckedChange={(checked) => autoToggleMutation.mutate(checked)}
            disabled={autoToggleMutation.isPending || !profile || !memoryEnabled}
            aria-label="Von selbst merken einschalten"
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title="Erinnerungen"
        aside={
          <>
            <span className="text-sm tabular-nums text-grey-600 dark:text-grey-400">
              {isLoading ? '…' : memories.length}
            </span>
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={showAddForm}
              onClick={() => setShowAddForm(!showAddForm)}
            >
              <Plus className="size-4" />
              Hinzufügen
            </Button>
          </>
        }
      >
        {showAddForm && (
          <div className="flex flex-col gap-sm py-3">
            <textarea
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder={
                newKind === 'anweisung'
                  ? 'z.B. „Immer in der Sie-Form schreiben."'
                  : `z.B. „Ich bin ${IS_GRUENERATOR ? 'Kreisverbandsvorstand' : 'im Vereinsvorstand'} in Berlin-Mitte."`
              }
              aria-label="Neue Erinnerung"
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
                options={KINDS.map((k) => ({
                  value: k,
                  label: KIND_LABEL[k],
                  title: KIND_HINT[k],
                }))}
              />
              <span className="text-xs text-grey-600 dark:text-grey-400">{KIND_HINT[newKind]}</span>
              <div className="flex-1" />
              <span className="text-xs text-grey-600 dark:text-grey-400">
                {newText.length}/{MEMORY_TEXT_MAX_CHARS}
              </span>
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

        {memories.length > 0 && (
          <div className="flex flex-col gap-sm py-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-grey-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Erinnerungen durchsuchen..."
                aria-label="Erinnerungen durchsuchen"
                className="w-full rounded-md border border-grey-500 bg-input-bg py-1.5 pl-8 pr-sm text-sm text-foreground placeholder:text-grey-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-grey-500"
              />
            </div>
            <SegmentedControl
              aria-label="Nach Art filtern"
              value={filterKind}
              onChange={setFilterKind}
              options={FILTER_OPTIONS}
            />
          </div>
        )}

        {isLoading ? (
          <SettingsCardsSkeleton cards={4} />
        ) : queryError ? (
          <p role="alert" className="m-0 py-3 text-sm text-red-700 dark:text-red-300">
            {queryError.message}
          </p>
        ) : (
          <MemoryList
            memories={filteredMemories}
            queryKey={queryKey}
            projectNames={projectNames}
            empty={
              memories.length === 0
                ? `Noch keine Erinnerungen. Sag ${IS_GRUENERATOR ? 'dem Grünerator' : CURRENT_PRODUCT.name} im Chat „merk dir …" — oder trag hier etwas ein.`
                : 'Keine Erinnerungen gefunden.'
            }
          />
        )}
      </SettingsSection>

      <SettingsSection title="Verwalten">
        <ManageRow
          title="Erinnerungen importieren"
          description="Aus einem anderen Assistenten, aus einem eigenen Export oder aus deinen Chats"
        >
          <Button variant="outline" size="sm" onClick={() => setShowImportDialog(true)}>
            <Upload className="size-3.5" />
            Importieren
          </Button>
        </ManageRow>
        {memories.length > 0 && (
          <>
            <ManageRow title="Erinnerungen exportieren" description="Alle Einträge als JSON-Datei">
              <Button variant="outline" size="sm" onClick={() => void handleExport()}>
                <Download className="size-3.5" />
                Exportieren
              </Button>
            </ManageRow>
            <ManageRow
              title="Als Text kopieren"
              description="Alle Einträge als Liste, nach Anweisungen und Fakten getrennt"
            >
              <Button variant="outline" size="sm" onClick={() => void handleCopyText()}>
                <Copy className="size-3.5" />
                Kopieren
              </Button>
            </ManageRow>
            <ManageRow
              title="Alle Erinnerungen löschen"
              description="Entfernt jeden Eintrag. Das lässt sich nicht rückgängig machen."
            >
              <Button
                variant="outline"
                size="sm"
                className="text-red-700 hover:text-red-700 dark:text-red-300"
                onClick={() => setShowDeleteAllDialog(true)}
              >
                <Trash2 className="size-3.5" />
                Alle löschen
              </Button>
            </ManageRow>
          </>
        )}
      </SettingsSection>

      <MemoryImportDialog
        open={showImportDialog}
        onOpenChange={setShowImportDialog}
        existing={generalMemories}
        onImported={() => void queryClient.invalidateQueries({ queryKey })}
      />

      <Dialog open={showDeleteAllDialog} onOpenChange={setShowDeleteAllDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Alle Erinnerungen löschen?</DialogTitle>
            <DialogDescription>
              Diese Aktion löscht alle gespeicherten Erinnerungen unwiderruflich.{' '}
              {IS_GRUENERATOR ? 'Der Grünerator' : CURRENT_PRODUCT.name}
              berücksichtigt danach nichts mehr aus früheren Gesprächen.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowDeleteAllDialog(false)}
              disabled={deleteAllMutation.isPending}
            >
              Abbrechen
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteAllMutation.mutate()}
              disabled={deleteAllMutation.isPending}
            >
              {deleteAllMutation.isPending ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin" />
                  Lösche…
                </>
              ) : (
                'Alle löschen'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});
