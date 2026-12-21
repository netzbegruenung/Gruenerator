import { useAuiState } from '@assistant-ui/react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { createContext, memo, useCallback, useContext, useState } from 'react';

import { GruenOMatAssistantMessage } from '../components/GruenOMatAssistantMessage';

import { type BotConfig } from './botConfig';

type Vote = 'helpful' | 'not_helpful';

const BotConfigContext = createContext<BotConfig | null>(null);

export const BotConfigProvider = BotConfigContext.Provider;

/**
 * One thumb per answer, kept only in this component: the server stores a daily counter and
 * nothing that ties it to the question, the answer or the visitor. A failed request is not
 * retried; the thumb stays as the visitor set it.
 */
function VoteBar() {
  const config = useContext(BotConfigContext);
  const [vote, setVote] = useState<Vote | null>(null);

  const send = useCallback(
    (next: Vote) => {
      if (!config || vote) return;
      setVote(next);
      void fetch(`${config.chatPath}/vote`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vote: next, token: config.token }),
      }).catch(() => undefined);
    },
    [config, vote]
  );

  if (!config) return null;
  const button = (kind: Vote, label: string, Icon: typeof ThumbsUp) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={vote === kind}
      disabled={vote !== null && vote !== kind}
      onClick={() => send(kind)}
      className="inline-flex size-8 items-center justify-center rounded-md text-foreground-muted hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800 disabled:opacity-40 aria-pressed:text-primary"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );

  return (
    <div className="-mt-2 flex items-center gap-1 pl-8" role="group" aria-label="Antwort bewerten">
      {button('helpful', 'Hilfreich', ThumbsUp)}
      {button('not_helpful', 'Nicht hilfreich', ThumbsDown)}
      <span className="sr-only" role="status">
        {vote ? 'Danke für deine Rückmeldung.' : ''}
      </span>
    </div>
  );
}

/** The Grün-O-Mat's answer plus thumbs once the answer is complete and is text. */
function BotAssistantMessageInner() {
  const done = useAuiState((s) => s.message.status?.type === 'complete');
  const hasText = useAuiState((s) =>
    s.message.content.some((part) => part.type === 'text' && part.text !== '')
  );
  return (
    <>
      <GruenOMatAssistantMessage />
      {done && hasText && <VoteBar />}
    </>
  );
}

export const BotAssistantMessage = memo(BotAssistantMessageInner);
