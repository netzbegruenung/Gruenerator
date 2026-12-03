import { getContractsClient } from '@gruenerator/shared/api';
import { memo, useState } from 'react';

import { useReadonlyMode } from '../../context/ReadonlyModeContext';
import { notifyError } from '../../lib/notify';

/**
 * A saved or changed memory, with "Vergessen" in place — the settings tab is
 * otherwise the only way to take back what the chat just kept. A 404 means
 * the row is already gone, which is the outcome the person asked for.
 */
export const MemoryNoteResult = memo(function MemoryNoteResult({
  text,
  memoryId,
}: {
  text: string;
  memoryId: string;
}) {
  const readonly = useReadonlyMode();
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
      ) : readonly ? null : (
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
