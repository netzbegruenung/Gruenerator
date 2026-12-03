import { getContractsClient } from '@gruenerator/shared/api';
import { createContext, memo, useContext, useState } from 'react';

import { useReadonlyMode } from '../../context/ReadonlyModeContext';
import { notifyError } from '../../lib/notify';

/**
 * False inside a turn someone else sent (a teammate's turn in a shared
 * thread): the memory belongs to them, the DELETE would answer 404 for this
 * person and the line would look forgotten while the entry stays. Provided by
 * `AssistantMessage`; outside a message the default lets the button show.
 */
export const MemoryForgetAllowedContext = createContext(true);

/**
 * A saved or changed memory, with "Vergessen" in place — the settings tab is
 * otherwise the only way to take back what the chat just kept. A 404 means
 * the row is already gone, which is the outcome the person asked for (only the
 * turn's author sees the button, see `MemoryForgetAllowedContext`).
 */
export const MemoryNoteResult = memo(function MemoryNoteResult({
  text,
  memoryId,
}: {
  text: string;
  memoryId: string;
}) {
  const readonly = useReadonlyMode();
  const forgetAllowed = useContext(MemoryForgetAllowedContext);
  const [status, setStatus] = useState<'idle' | 'pending' | 'forgotten'>('idle');

  const forget = async () => {
    setStatus('pending');
    try {
      const res = await getContractsClient().memory.remove({
        params: { id: memoryId },
        body: {},
      });
      if (res.status === 200 || res.status === 404) {
        setStatus('forgotten');
        return;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (error) {
      console.error('Memory forget error:', error);
      setStatus('idle');
      notifyError('Erinnerung konnte nicht vergessen werden', 'Bitte versuche es erneut.');
    }
  };

  return (
    <div className="flex items-start justify-between gap-2 text-xs">
      <p
        className={`text-foreground-muted whitespace-pre-wrap ${status === 'forgotten' ? 'line-through' : ''}`}
      >
        {text}
      </p>
      {status === 'forgotten' ? (
        <span role="status" className="shrink-0 text-foreground-muted">
          Vergessen
        </span>
      ) : readonly || !forgetAllowed ? null : (
        <button
          type="button"
          onClick={() => void forget()}
          disabled={status === 'pending'}
          aria-label="Erinnerung vergessen"
          className="shrink-0 rounded px-1.5 py-0.5 font-medium text-foreground-muted hover:bg-surface-hover hover:text-foreground disabled:opacity-60"
        >
          Vergessen
        </button>
      )}
    </div>
  );
});
