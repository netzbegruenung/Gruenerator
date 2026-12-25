'use client';

import {
  getSharepicTemplateDescriptor,
  type CanvasAiOperation,
  type CanvasTemplateType,
} from '@gruenerator/contracts';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';

import { useChatConfigStore } from '../../stores/chatConfigStore';
import { applySharepicUpdate, useSharepicLiveStore } from '../../stores/sharepicLiveStore';

/** `size` is offered for creator sharepics only (#6220). */
export type QuickEditMode = 'text' | 'background' | 'size';

const FIELD_CLASS =
  'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground';

/**
 * Quick edit of a docked sharepic: the template's text fields, or a stock
 * background query. Sends the chat edit's own operations to the server, which
 * writes a version through the same door as a chat turn — a field left
 * unchanged sends nothing.
 */
export function QuickEditPanel({
  variantId,
  canvasId,
  canvasType,
  mode,
  values,
  onClose,
}: {
  variantId: string;
  canvasId: string;
  canvasType: CanvasTemplateType;
  mode: QuickEditMode;
  /** The sharepic's current flat state. */
  values: Record<string, unknown>;
  onClose: () => void;
}) {
  const descriptor = getSharepicTemplateDescriptor(canvasType);
  const fields = descriptor?.textFields ?? [];
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(error ?? '', 'assertive');

  const current = (stateKey: string) =>
    typeof values[stateKey] === 'string' ? (values[stateKey] as string) : '';

  const operations: CanvasAiOperation[] =
    mode === 'text'
      ? fields
          .filter((f) => f.field in drafts && drafts[f.field] !== current(f.stateKey))
          .map((f) => ({
            kind: 'set-text' as const,
            field: f.field,
            label: f.label,
            value: drafts[f.field] ?? '',
          }))
      : query.trim().length >= 2
        ? [{ kind: 'set-background-image' as const, query: query.trim() }]
        : [];

  const save = async () => {
    const apply = useChatConfigStore.getState().applySharepicOps;
    if (!apply || operations.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apply(canvasId, { canvasType, operations });
      if (result.ok) {
        // The route answers for the canvas; this panel knows the variant.
        applySharepicUpdate({ ...result.event, variantId });
        // The mark pointed into the version that was just replaced.
        useSharepicLiveStore.getState().setMarkedRegion(null);
        onClose();
      } else {
        setError(result.error);
      }
    } catch {
      setError('Die Änderung konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-2 rounded-lg border border-border bg-background p-3">
      {mode === 'text' ? (
        fields.map((f) => (
          <label key={f.field} className="flex flex-col gap-1 text-xs text-foreground-muted">
            {f.label}
            <textarea
              rows={2}
              className={FIELD_CLASS}
              value={drafts[f.field] ?? current(f.stateKey)}
              onChange={(e) => setDrafts((d) => ({ ...d, [f.field]: e.target.value }))}
            />
          </label>
        ))
      ) : (
        <label className="flex flex-col gap-1 text-xs text-foreground-muted">
          Neues Hintergrundbild
          <input
            type="text"
            className={FIELD_CLASS}
            placeholder="z. B. Windrad im Abendlicht"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      {error ? <p className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          Verwerfen
        </Button>
        <Button
          variant="brand"
          size="brand-sm"
          onClick={() => void save()}
          disabled={busy || operations.length === 0}
        >
          Übernehmen
        </Button>
      </div>
    </div>
  );
}
