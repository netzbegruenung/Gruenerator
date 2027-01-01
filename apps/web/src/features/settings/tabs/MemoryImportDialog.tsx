/**
 * Erinnerungen importieren — from another assistant's memory (pasted text, split
 * by the server's model) or from the person's own JSON export (read here, no
 * model). Both end in the same preview, and nothing is saved before the person
 * picks the rows and confirms.
 */
import {
  MEMORY_IMPORT_TEXT_MAX_CHARS,
  MEMORY_MAX_ENTRIES,
  MEMORY_MAX_TOTAL_CHARS,
  MEMORY_TEXT_MAX_CHARS,
  memoryImportFileSchema,
  type MemoryImportCandidateStatus,
  type MemoryImportPreviewResponse,
  type MemoryKind,
  type UserMemory,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  UploadZone,
  toast,
  useAnnouncement,
} from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Copy, RefreshCw, Upload } from 'lucide-react';
import { useState } from 'react';

import SegmentedControl from '../components/SegmentedControl';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '@/config/product';

type Source = 'text' | 'file' | 'chats';

interface PreviewRow {
  kind: MemoryKind;
  text: string;
  status: MemoryImportCandidateStatus;
  selected: boolean;
}

interface Preview {
  rows: PreviewRow[];
  remaining: MemoryImportPreviewResponse['remaining'];
  /** Project entries of the own export, left out: the import writes general ones only. */
  omittedProjectEntries: number;
  /** Chats whose typed text was read („Aus meinen Chats"); null for text and file. */
  threadsRead: number | null;
}

const KIND_OPTIONS: Array<{ value: MemoryKind; label: string }> = [
  { value: 'anweisung', label: 'Anweisung' },
  { value: 'fakt', label: 'Fakt' },
];

/** What the person copies into the old assistant to get its memory as text. */
export const HELP_PROMPT =
  'Liste alles auf, was du dir über mich gemerkt hast: Angaben zu meiner Person und Arbeit sowie Vorgaben, wie ich Antworten haben möchte. Schreib jeden Punkt als eigenen Satz in eine eigene Zeile, ohne Einleitung und ohne Kommentar.';

/** Same comparison as the server's dedup: trimmed, single-spaced, case-folded. */
const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

function remainingFor(existing: readonly UserMemory[]): Preview['remaining'] {
  const chars = existing.reduce((n, m) => n + m.text.length, 0);
  return {
    entries: Math.max(MEMORY_MAX_ENTRIES - existing.length, 0),
    chars: Math.max(MEMORY_MAX_TOTAL_CHARS - chars, 0),
  };
}

/** The own export, read leniently — older builds wrote no `origin`. */
function previewFromExport(raw: string, existing: readonly UserMemory[]): Preview | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = memoryImportFileSchema.safeParse(json);
  if (!parsed.success) return null;

  const held = new Set(existing.map((m) => normalize(m.text)));
  const seen = new Set<string>();
  const rows: PreviewRow[] = [];
  let omittedProjectEntries = 0;
  for (const memory of parsed.data.memories) {
    if (memory.groupId != null) {
      omittedProjectEntries++;
      continue;
    }
    const text = memory.text.trim().replace(/\s+/g, ' ');
    const key = normalize(text);
    if (!text || text.length > MEMORY_TEXT_MAX_CHARS || seen.has(key)) continue;
    seen.add(key);
    const status = held.has(key) ? 'duplicate' : 'new';
    rows.push({ kind: memory.kind, text, status, selected: status === 'new' });
  }
  return { rows, remaining: remainingFor(existing), omittedProjectEntries, threadsRead: null };
}

interface MemoryImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The person's current memories — the file path checks duplicates and room against them. */
  existing: readonly UserMemory[];
  onImported: () => void;
}

export default function MemoryImportDialog({
  open,
  onOpenChange,
  existing,
  onImported,
}: MemoryImportDialogProps) {
  const [source, setSource] = useState<Source>('text');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(error ?? '', 'assertive');

  function reset() {
    setText('');
    setPreview(null);
    setError(null);
    setSource('text');
  }

  const previewMutation = useMutation({
    mutationFn: async (pasted: string) => {
      const res = await getContractsClient().memory.importPreview({ body: { text: pasted } });
      if (res.status !== 200) {
        // A rate-limit 429 is not in the contract; its body may lack `message`.
        const body = res.body as { message?: string } | null;
        throw new ApiError(res.status, body?.message ?? 'Die Vorschau ist fehlgeschlagen.');
      }
      return res.body;
    },
    onMutate: () => setError(null),
    onSuccess: (body) =>
      setPreview({
        rows: body.candidates.map((c) => ({ ...c, selected: c.status === 'new' })),
        remaining: body.remaining,
        omittedProjectEntries: 0,
        threadsRead: null,
      }),
    onError: (err: Error) => setError(err.message || 'Die Vorschau ist fehlgeschlagen.'),
  });

  const chatsMutation = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().memory.importPreviewFromChats({ body: {} });
      if (res.status !== 200) {
        // A rate-limit 429 is not in the contract; its body may lack `message`.
        const body = res.body as { message?: string } | null;
        throw new ApiError(res.status, body?.message ?? 'Die Vorschau ist fehlgeschlagen.');
      }
      return res.body;
    },
    onMutate: () => setError(null),
    onSuccess: (body) =>
      setPreview({
        rows: body.candidates.map((c) => ({ ...c, selected: c.status === 'new' })),
        remaining: body.remaining,
        omittedProjectEntries: 0,
        threadsRead: body.threadsRead,
      }),
    onError: (err: Error) => setError(err.message || 'Die Vorschau ist fehlgeschlagen.'),
  });

  const importMutation = useMutation({
    mutationFn: async (entries: Array<{ kind: MemoryKind; text: string }>) => {
      const res = await getContractsClient().memory.import({ body: { entries } });
      if (res.status !== 200) throw new ApiError(res.status, res.body.message);
      return res.body;
    },
    onMutate: () => setError(null),
    onSuccess: (body) => {
      toast.success(
        body.created === 1 ? '1 Erinnerung importiert.' : `${body.created} Erinnerungen importiert.`
      );
      if (body.skipped.length > 0) {
        toast.info(`${body.skipped.length} übersprungen (schon vorhanden oder Gedächtnis voll).`);
      }
      onImported();
      reset();
      onOpenChange(false);
    },
    onError: (err: Error) => setError(err.message || 'Der Import ist fehlgeschlagen.'),
  });

  const busy = previewMutation.isPending || chatsMutation.isPending || importMutation.isPending;

  async function handleFile(file: File) {
    setError(null);
    const result = previewFromExport(await file.text(), existing);
    if (!result) {
      setError(`Die Datei ist kein Export des ${CURRENT_PRODUCT.name}-Gedächtnisses.`);
      return;
    }
    setPreview(result);
  }

  async function copyHelpPrompt() {
    try {
      await navigator.clipboard.writeText(HELP_PROMPT);
      toast.success('Prompt kopiert.');
    } catch {
      toast.error('Kopieren fehlgeschlagen.');
    }
  }

  function updateRow(index: number, patch: Partial<PreviewRow>) {
    setPreview((p) =>
      p ? { ...p, rows: p.rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) } : p
    );
  }

  const selected = preview?.rows.filter((r) => r.selected && r.status === 'new') ?? [];
  const selectedChars = selected.reduce((n, r) => n + r.text.length, 0);
  const overLimit =
    preview != null &&
    (selected.length > preview.remaining.entries || selectedChars > preview.remaining.chars);

  const textareaClass =
    'w-full resize-y rounded-md border border-grey-500 bg-input-bg p-sm text-sm text-foreground placeholder:text-grey-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-grey-500';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-[36rem]">
        <DialogHeader>
          <DialogTitle>Erinnerungen importieren</DialogTitle>
          <DialogDescription>
            {preview
              ? 'Wähle aus, was ins Gedächtnis soll. Gespeichert wird erst, wenn Du bestätigst.'
              : 'Aus einem anderen Assistenten, aus einem eigenen Export oder aus Deinen Chats.'}
          </DialogDescription>
        </DialogHeader>

        {!preview && (
          <div className="flex flex-col gap-4">
            <SegmentedControl
              aria-label="Quelle"
              value={source}
              onChange={(next) => {
                // A preview still running would land under the other source.
                if (busy) return;
                setSource(next);
                setError(null);
              }}
              options={[
                { value: 'text', label: 'Text einfügen' },
                { value: 'file', label: 'Datei' },
                { value: 'chats', label: 'Aus meinen Chats' },
              ]}
            />

            {source === 'text' ? (
              <>
                <div className="flex flex-col gap-2 rounded-md bg-grey-100 p-sm dark:bg-grey-800">
                  <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
                    Frag Deinen bisherigen Assistenten (etwa ChatGPT oder Claude) damit nach seinen
                    Erinnerungen und füge die Antwort unten ein:
                  </p>
                  <p className="m-0 text-sm text-foreground">{HELP_PROMPT}</p>
                  <Button
                    variant="outline"
                    size="xs"
                    className="self-start"
                    onClick={() => void copyHelpPrompt()}
                  >
                    <Copy className="size-3" />
                    Prompt kopieren
                  </Button>
                </div>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  aria-label="Text aus dem anderen Assistenten"
                  placeholder="Antwort hier einfügen …"
                  className={textareaClass}
                  rows={8}
                  maxLength={MEMORY_IMPORT_TEXT_MAX_CHARS}
                  disabled={busy}
                />
                <div className="flex items-center justify-between gap-sm">
                  <span className="text-xs tabular-nums text-grey-600 dark:text-grey-400">
                    {text.length}/{MEMORY_IMPORT_TEXT_MAX_CHARS}
                  </span>
                  <Button
                    size="sm"
                    onClick={() => previewMutation.mutate(text.trim())}
                    disabled={busy || !text.trim()}
                  >
                    {previewMutation.isPending && <RefreshCw className="size-3.5 animate-spin" />}
                    Vorschau
                  </Button>
                </div>
              </>
            ) : source === 'chats' ? (
              <div className="flex flex-col gap-sm">
                <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
                  {IS_GRUENERATOR ? 'Der Grünerator' : CURRENT_PRODUCT.name} liest, was Du in Deinen
                  letzten 50 Chats selbst getippt hast, und schlägt vor, was er sich über Dich
                  merken könnte. Anhänge, eingefügte Texte, Projekt-Chats, geteilte und temporäre
                  Chats bleiben außen vor. Gespeichert wird nur, was Du auswählst.
                </p>
                <Button
                  size="sm"
                  className="self-end"
                  onClick={() => chatsMutation.mutate()}
                  disabled={busy}
                >
                  {chatsMutation.isPending && <RefreshCw className="size-3.5 animate-spin" />}
                  Chats durchsehen
                </Button>
              </div>
            ) : (
              <UploadZone
                accept={{ 'application/json': ['.json'] }}
                maxSizeMB={1}
                onFileSelected={(file) => void handleFile(file)}
                onError={setError}
                disabled={busy}
                icon={<Upload className="size-7" />}
                title="Export-Datei ablegen oder auswählen"
                dragActiveTitle="Datei hier ablegen"
                subtitle="JSON aus „Erinnerungen exportieren“"
              />
            )}
          </div>
        )}

        {preview && preview.threadsRead !== null && preview.threadsRead > 0 && (
          <p className="m-0 text-xs tabular-nums text-grey-600 dark:text-grey-400">
            {preview.threadsRead === 1 ? '1 Chat gelesen' : `${preview.threadsRead} Chats gelesen`}
          </p>
        )}

        {preview &&
          (preview.rows.length === 0 ? (
            <p className="m-0 py-3 text-sm text-grey-600 dark:text-grey-400">
              {preview.threadsRead === null
                ? 'Darin wurde nichts gefunden, was sich als Erinnerung importieren lässt.'
                : preview.threadsRead === 0
                  ? 'In Deinen letzten Chats gibt es keine selbst getippten Nachrichten, aus denen sich etwas lernen lässt.'
                  : 'In Deinen letzten Chats steht nichts, was sich dauerhaft zu merken lohnt.'}
            </p>
          ) : (
            <div className="flex flex-col gap-sm">
              <ul className="m-0 flex max-h-[45vh] list-none flex-col divide-y divide-grey-200 overflow-y-auto p-0 dark:divide-grey-700">
                {preview.rows.map((row, index) => {
                  const id = `memory-import-${index}`;
                  const duplicate = row.status === 'duplicate';
                  return (
                    <li key={id} className="flex flex-wrap items-start gap-sm py-2">
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={row.selected && !duplicate}
                        disabled={duplicate || busy}
                        onCheckedChange={(checked) =>
                          updateRow(index, { selected: checked === true })
                        }
                      />
                      <label
                        htmlFor={id}
                        className={
                          duplicate
                            ? 'min-w-0 flex-1 text-sm text-grey-500 dark:text-grey-400'
                            : 'min-w-0 flex-1 text-sm text-foreground'
                        }
                      >
                        {row.text}
                        {duplicate && <span className="block text-xs">Schon gespeichert</span>}
                      </label>
                      {!duplicate && (
                        <SegmentedControl
                          aria-label={`Art: ${row.text}`}
                          value={row.kind}
                          onChange={(kind) => updateRow(index, { kind })}
                          options={KIND_OPTIONS}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              <p
                className={
                  overLimit
                    ? 'm-0 text-xs tabular-nums text-red-700 dark:text-red-300'
                    : 'm-0 text-xs tabular-nums text-grey-600 dark:text-grey-400'
                }
              >
                {selected.length} von {preview.remaining.entries} freien Einträgen · {selectedChars}{' '}
                von {preview.remaining.chars} freien Zeichen
                {overLimit && ' — wähle Einträge ab, sonst passt nicht alles ins Gedächtnis.'}
              </p>
            </div>
          ))}

        {preview && preview.omittedProjectEntries > 0 && (
          <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
            {preview.omittedProjectEntries === 1
              ? '1 Projekt-Eintrag wurde ausgelassen. Er gehört zu einem Projekt und lässt sich nicht importieren.'
              : `${preview.omittedProjectEntries} Projekt-Einträge wurden ausgelassen. Sie gehören zu einem Projekt und lassen sich nicht importieren.`}
          </p>
        )}

        {error && <p className="m-0 text-sm text-red-700 dark:text-red-300">{error}</p>}

        {preview && (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setPreview(null);
                setError(null);
              }}
              disabled={busy}
            >
              Zurück
            </Button>
            <Button
              onClick={() =>
                importMutation.mutate(selected.map((r) => ({ kind: r.kind, text: r.text })))
              }
              disabled={busy || selected.length === 0 || overLimit}
            >
              {importMutation.isPending && <RefreshCw className="size-3.5 animate-spin" />}
              Importieren
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
