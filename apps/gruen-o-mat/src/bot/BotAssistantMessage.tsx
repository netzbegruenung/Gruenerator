import { ThreadPrimitive, useAuiState } from '@assistant-ui/react';
import { type NotebookMessageMetadata } from '@gruenerator/chat';
import { Check, Copy, Mail, Shapes, ThumbsDown, ThumbsUp } from 'lucide-react';
import { createContext, memo, useCallback, useContext, useState } from 'react';

import { GruenOMatAssistantMessage } from '../components/GruenOMatAssistantMessage';

import { BOT_CONTACT_LINK_ID, type BotConfig } from './botConfig';
import { SIMPLER_PROMPT, withoutMarkers } from './botText';
import { postToChatbot } from './visitorFetch';

type Vote = 'helpful' | 'not_helpful';

const BotConfigContext = createContext<BotConfig | null>(null);

export const BotConfigProvider = BotConfigContext.Provider;

export const useBotConfig = () => useContext(BotConfigContext);

const ICON_BUTTON =
  'inline-flex size-8 items-center justify-center rounded-md text-foreground-muted hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800 disabled:opacity-40 aria-pressed:text-primary';

/** Follow-up chips under the newest answer: the owner's suggestions nobody asked yet. */
const FOLLOW_UPS_MAX = 3;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const label = copied ? 'Kopiert' : 'Antwort kopieren';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        void navigator.clipboard
          .writeText(withoutMarkers(text))
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          })
          .catch(() => undefined);
      }}
      className={ICON_BUTTON}
    >
      {copied ? (
        <Check className="size-4" aria-hidden="true" />
      ) : (
        <Copy className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * One thumb per answer, kept only in this component: the server stores a daily counter and
 * nothing that ties it to the question, the answer or the visitor. A failed request is not
 * retried; the thumb stays as the visitor set it.
 */
function VoteButtons({ config }: { config: BotConfig }) {
  const [vote, setVote] = useState<Vote | null>(null);

  const send = useCallback(
    (next: Vote) => {
      if (vote) return;
      setVote(next);
      void postToChatbot(config, `${config.chatPath}/vote`, { vote: next }).catch(() => undefined);
    },
    [config, vote]
  );

  const button = (kind: Vote, label: string, Icon: typeof ThumbsUp) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={vote === kind}
      disabled={vote !== null && vote !== kind}
      onClick={() => send(kind)}
      className={ICON_BUTTON}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );

  return (
    <>
      {button('helpful', 'Hilfreich', ThumbsUp)}
      {button('not_helpful', 'Nicht hilfreich', ThumbsDown)}
      <span className="sr-only" role="status">
        {vote ? 'Danke für deine Rückmeldung.' : ''}
      </span>
    </>
  );
}

/** Opens the footer's contact link (rendered by the server; the app never holds the address). */
function ContactButton() {
  return (
    <button
      type="button"
      onClick={() => document.getElementById(BOT_CONTACT_LINK_ID)?.click()}
      className="ml-1 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-sm text-foreground hover:bg-grey-100 dark:hover:bg-grey-800"
    >
      <Mail className="size-4" aria-hidden="true" />
      Kontakt aufnehmen
    </button>
  );
}

/** Asks the same question once more, in plain language; counts as a question. */
function SimplerButton() {
  return (
    <ThreadPrimitive.Suggestion
      prompt={SIMPLER_PROMPT}
      send
      className="ml-1 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-sm text-foreground hover:bg-grey-100 dark:hover:bg-grey-800"
    >
      <Shapes className="size-4" aria-hidden="true" />
      Einfacher erklären
    </ThreadPrimitive.Suggestion>
  );
}

function FollowUps({ config }: { config: BotConfig }) {
  // A selector must return a stable value: a fresh array each call loops React (#185), so the
  // asked questions travel as one string, one per line.
  const asked = useAuiState((s) =>
    s.thread.messages
      .filter((m) => m.role === 'user')
      .map((m) =>
        m.content
          .map((part) => (part.type === 'text' ? part.text : ''))
          .join('')
          .trim()
      )
      .join('\n')
  ).split('\n');
  const open = config.suggestions.filter((s) => !asked.includes(s)).slice(0, FOLLOW_UPS_MAX);
  if (open.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2 pl-8" aria-label="Weitere Fragen">
      {open.map((prompt) => (
        <ThreadPrimitive.Suggestion
          key={prompt}
          prompt={prompt}
          send
          className="rounded-2xl border border-border px-3 py-1.5 text-left text-sm text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        >
          {prompt}
        </ThreadPrimitive.Suggestion>
      ))}
    </div>
  );
}

/**
 * The Grün-O-Mat's answer plus, once it is complete text: copy, thumbs, a contact button when
 * no source answered it, and under the newest answer the suggestions nobody asked yet.
 */
function BotAssistantMessageInner() {
  const config = useBotConfig();
  const done = useAuiState((s) => s.message.status?.type === 'complete');
  const isLast = useAuiState((s) => s.message.isLast);
  const text = useAuiState((s) =>
    s.message.content.map((part) => (part.type === 'text' ? part.text : '')).join('')
  );
  const unanswered = useAuiState(
    (s) =>
      ((s.message.metadata?.custom as NotebookMessageMetadata | undefined)?.citations?.length ??
        0) === 0
  );
  const finished = done && text !== '' && config !== null;
  return (
    <>
      <GruenOMatAssistantMessage />
      {finished && (
        <div className="-mt-2 flex items-center gap-1 pl-8" role="group" aria-label="Antwort">
          <CopyButton text={text} />
          <VoteButtons config={config} />
          {unanswered && config.hasContact && <ContactButton />}
          {!unanswered && isLast && <SimplerButton />}
        </div>
      )}
      {finished && isLast && <FollowUps config={config} />}
    </>
  );
}

export const BotAssistantMessage = memo(BotAssistantMessageInner);
