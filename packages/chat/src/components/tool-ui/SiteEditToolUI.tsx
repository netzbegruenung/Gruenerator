'use client';

import {
  SITE_AI_EDIT_EVENT,
  SITE_UNDO_GONE_CODE,
  type SiteAiEditEventDetail,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAnnouncement } from '@gruenerator/ui';
import { Check, Undo2 } from 'lucide-react';
import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { ToolCallUI } from '../ToolCallUI';

/**
 * `site_bearbeiten` / `site_neu_aufbauen`: the usual result line plus „Zurücknehmen“.
 *
 * One undo key covers every change of one chat turn (`undoKeyOf` on the server), so two
 * cards of the same turn share one state: taking back on one marks both.
 */

type UndoStatus = 'idle' | 'busy' | 'done' | 'gone' | 'error';

const undoStatus = new Map<string, UndoStatus>();
const listeners = new Set<() => void>();

function setUndoStatus(key: string, status: UndoStatus): void {
  undoStatus.set(key, status);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useUndoStatus(key: string): UndoStatus {
  return useSyncExternalStore(
    subscribe,
    () => undoStatus.get(key) ?? 'idle',
    () => 'idle'
  );
}

interface SiteUndo {
  siteId: string;
  key: string;
}

function readUndo(result: unknown): SiteUndo | null {
  if (!result || typeof result !== 'object') return null;
  const undo = (result as { undo?: unknown }).undo;
  if (!undo || typeof undo !== 'object') return null;
  const { siteId, key } = undo as Record<string, unknown>;
  return typeof siteId === 'string' && typeof key === 'string' ? { siteId, key } : null;
}

function readChanged(result: unknown): string[] {
  const changed = (result as { changed?: unknown } | null)?.changed;
  return Array.isArray(changed) ? changed.filter((id): id is string => typeof id === 'string') : [];
}

export async function takeBackSiteStep(undo: SiteUndo): Promise<UndoStatus> {
  try {
    const res = await getContractsClient().sites.undoAiEdit({
      params: { id: undo.siteId },
      body: { undoKey: undo.key },
    });
    if (res.status === 200) return 'done';
    if (res.status === 410) return 'gone';
    return 'error';
  } catch {
    return 'error';
  }
}

const STATUS_TEXT: Partial<Record<UndoStatus, string>> = {
  done: 'Zurückgenommen',
  gone: 'Lässt sich nicht mehr zurücknehmen',
  error: 'Zurücknehmen ging gerade nicht. Versuch es noch einmal.',
};

const SiteUndoButton = memo(function SiteUndoButton({ undo }: { undo: SiteUndo }) {
  const status = useUndoStatus(undo.key);
  useAnnouncement(STATUS_TEXT[status] ?? '', status === 'error' ? 'assertive' : 'polite');

  if (status === 'done' || status === 'gone') {
    return (
      <p className="ms-1 mt-1 inline-flex items-center gap-1.5 text-xs text-foreground-muted">
        {status === 'done' && <Check className="size-3.5 text-primary" aria-hidden />}
        {STATUS_TEXT[status]}
      </p>
    );
  }

  const onClick = async (): Promise<void> => {
    setUndoStatus(undo.key, 'busy');
    setUndoStatus(undo.key, await takeBackSiteStep(undo));
  };

  return (
    <div className="ms-1 mt-1 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={status === 'busy'}
        className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-foreground/[0.05] disabled:opacity-60"
      >
        <Undo2 className="size-3.5" aria-hidden />
        {status === 'busy' ? 'Nehme zurück …' : 'Zurücknehmen'}
      </button>
      {status === 'error' && <span className="text-xs text-destructive">{STATUS_TEXT.error}</span>}
    </div>
  );
});

export function SiteEditToolUI({
  toolName,
  args,
  result,
}: {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
}) {
  const undo = readUndo(result);
  // Only a result that arrives while this card is mounted is live; an old message drawn
  // again on load already has its result and must not move the editor.
  const hadResultAtMount = useRef(result !== undefined);
  const [announced, setAnnounced] = useState(false);
  useEffect(() => {
    if (hadResultAtMount.current || announced || !undo) return;
    setAnnounced(true);
    const detail: SiteAiEditEventDetail = { siteId: undo.siteId, changed: readChanged(result) };
    window.dispatchEvent(new CustomEvent(SITE_AI_EDIT_EVENT, { detail }));
  }, [announced, result, undo]);

  return (
    <>
      <ToolCallUI
        toolName={toolName}
        args={args}
        state={result ? 'result' : 'call'}
        result={result}
      />
      {undo && <SiteUndoButton undo={undo} />}
    </>
  );
}
