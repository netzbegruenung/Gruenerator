'use client';

import {
  parseSharepicChatProps,
  sharepicQuickEditFields,
  type SharepicQuickEditBody,
} from '@gruenerator/contracts';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';

import { dropCachedSharepicRender } from '../../hooks/useSharepicThumbnail';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useSharepicAltStore } from '../../stores/sharepicAltStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../../stores/sharepicReviewStore';

import type { QuickEditMode } from './QuickEditPanel';

const FIELD_CLASS =
  'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground';

/**
 * Quick edit of a docked chat CREATOR sharepic (freeform*). Same two actions as
 * the template panel, but the texts come from the creator spec (what the spec
 * defines as texts, in reading order) and the server edits the thread's
 * persisted spec — a field left unchanged sends nothing.
 */
export function CreatorQuickEditPanel({
  threadId,
  variantId,
  props,
  mode,
  canvasBound = false,
  onClose,
}: {
  threadId: string;
  variantId: string;
  /** The sharepic's current props: the reviewed ones when the review corrected it. */
  props: Record<string, unknown>;
  mode: QuickEditMode;
  /** The variant is a canvas: saving lets go of it. */
  canvasBound?: boolean;
  onClose: () => void;
}) {
  const spec = parseSharepicChatProps(props)?.creatorSpec ?? null;
  const fields = spec ? sharepicQuickEditFields(spec) : [];
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(error ?? '', 'assertive');

  const body: SharepicQuickEditBody | null =
    mode === 'text'
      ? (() => {
          const texts = fields
            .filter((f) => f.item in drafts && drafts[f.item] !== f.text)
            .map((f) => ({ item: f.item, text: drafts[f.item] ?? '' }));
          return texts.length > 0 ? { texts } : null;
        })()
      : query.trim().length >= 2
        ? { background: { query: query.trim() } }
        : null;

  const emptyField = mode === 'text' && Object.values(drafts).some((t) => t.trim().length === 0);

  const save = async () => {
    const edit = useChatConfigStore.getState().quickEditCreatorSharepic;
    if (!edit || !body) return;
    setBusy(true);
    setError(null);
    try {
      const res = await edit(threadId, variantId, body);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { creatorSpec, attributions, editorChangesDropped } = res.result;
      const next: Record<string, unknown> = {
        ...props,
        creatorSpec,
        attributions,
        ...(editorChangesDropped && { editorChangesDropped: true }),
      };
      // The card and the panel render the corrected props, like after the vision review.
      dropCachedSharepicRender(variantId);
      useSharepicReviewStore.getState().setReviewed(variantId, next);
      const live = useSharepicLiveStore.getState();
      // The server dropped the alt texts of the replaced spec; so does the session.
      useSharepicAltStore.getState().clear(variantId);
      const active = live.activeVariant;
      if (active?.variantId === variantId) {
        const { confirmedAlts: _old, ...rest } = active;
        if (editorChangesDropped) {
          // The server let go of the canvas: the spec rules again.
          live.dropEntry(variantId);
          live.setActiveVariant({ ...rest, canvasId: null, initialProps: next });
        } else if (active.confirmedAlts) {
          live.setActiveVariant(rest);
        }
      } else if (editorChangesDropped) {
        live.dropEntry(variantId);
      }
      // The mark pointed into the version that was just replaced.
      live.setMarkedRegion(null);
      onClose();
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
          <label key={f.item} className="flex flex-col gap-1 text-xs text-foreground-muted">
            {f.label}
            <textarea
              rows={f.multiline ? 3 : 2}
              className={FIELD_CLASS}
              value={drafts[f.item] ?? f.text}
              onChange={(e) => setDrafts((d) => ({ ...d, [f.item]: e.target.value }))}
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
      {canvasBound ? (
        <p className="text-xs text-foreground-muted">
          Änderungen, die du im Editor gemacht hast, gelten für diese Karte dann nicht mehr.
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          Verwerfen
        </Button>
        <Button
          variant="brand"
          size="brand-sm"
          onClick={() => void save()}
          disabled={busy || body === null || emptyField}
        >
          Übernehmen
        </Button>
      </div>
    </div>
  );
}
