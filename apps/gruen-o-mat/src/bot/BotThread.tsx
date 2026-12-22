import { AuiIf, ThreadPrimitive, useAuiState } from '@assistant-ui/react';
import { NotebookComposer } from '@gruenerator/chat';
import { MessageCircleQuestion, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect } from 'react';

import { GruenOMatUserMessage } from '../components/GruenOMatUserMessage';

import { BotAssistantMessage, BotConfigProvider } from './BotAssistantMessage';
import { BOT_PRIVACY_LINK_ID, type BotConfig } from './botConfig';
import { clearHistory, saveHistory, type ThreadMessageView } from './botHistory';
import { withoutMarkers } from './botText';

const PLACEHOLDER = 'Stell deine Frage …';

/** Mirrors the finished turns into this tab's storage, so a page change keeps the conversation. */
function KeepHistory({ chatPath }: { chatPath: string }) {
  const running = useAuiState((s) => s.thread.isRunning);
  const messages = useAuiState((s) => s.thread.messages) as readonly ThreadMessageView[];
  useEffect(() => {
    if (!running) saveHistory(chatPath, messages);
  }, [chatPath, messages, running]);
  return null;
}

/**
 * Says what this is before anyone asks: a chatbot run by an AI that answers from released
 * documents (Art. 50 AI Act asks for exactly that), not a person.
 */
function AiLabel() {
  return (
    <p className="inline-flex items-center gap-1.5 text-sm text-foreground-muted">
      <Sparkles className="size-4" aria-hidden="true" />
      KI-Chatbot · antwortet nur aus freigegebenen Unterlagen
    </p>
  );
}

/** Before the first question: nothing is kept, and the privacy page one click away. */
function PrivacyNote() {
  return (
    <p className="mt-3 text-center text-xs text-foreground-muted">
      Deine Fragen werden nicht gespeichert.{' '}
      <button
        type="button"
        // The link itself is the server-rendered one in the footer: no address in page data.
        onClick={() => document.getElementById(BOT_PRIVACY_LINK_ID)?.click()}
        className="underline underline-offset-2 hover:text-foreground"
      >
        Datenschutz
      </button>
    </p>
  );
}

/**
 * Tells screen readers what happens without moving their focus: that an answer is on its way and,
 * once complete, the answer itself (without the source markers). Polite, so typing goes on.
 */
function AnswerAnnouncer() {
  const announcement = useAuiState((s) => {
    const last = s.thread.messages.at(-1);
    if (!last || last.role !== 'assistant') return '';
    if (last.status?.type === 'running') return 'Antwort wird geschrieben …';
    const text = last.content.map((part) => (part.type === 'text' ? part.text : '')).join('');
    return withoutMarkers(text);
  });
  return (
    <div className="sr-only" role="status" aria-atomic="true">
      {announcement}
    </div>
  );
}

/**
 * The launcher focuses this frame when it opens it: the question field takes that focus, unless
 * someone already sits on another control.
 */
function FocusComposerOnArrival() {
  useEffect(() => {
    const arrive = () => {
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLTextAreaElement>('#root textarea')?.focus();
    };
    window.addEventListener('focus', arrive);
    return () => window.removeEventListener('focus', arrive);
  }, []);
  return null;
}

/** The owner's example questions as buttons: one click asks it. */
function StartSuggestions({ suggestions }: { suggestions: readonly string[] }) {
  if (suggestions.length === 0) return null;
  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Vorgeschlagene Fragen">
      {suggestions.map((prompt) => (
        <ThreadPrimitive.Suggestion key={prompt} prompt={prompt} send asChild>
          <button
            type="button"
            className="flex min-h-11 items-start gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5 text-left text-sm text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
          >
            <MessageCircleQuestion
              className="mt-0.5 size-4 shrink-0 text-foreground-muted"
              aria-hidden="true"
            />
            <span>{prompt}</span>
          </button>
        </ThreadPrimitive.Suggestion>
      ))}
    </div>
  );
}

/**
 * The Chatbot's thread. Empty, it looks like the Grünerator's own `/chat` start: name and
 * greeting in the middle, the composer right below, the owner's questions as buttons under it.
 * Once asked, the Grün-O-Mat's messages run above a composer at the bottom, with „Neues
 * Gespräch“ on top.
 */
export function BotThread({ config }: { config: BotConfig }) {
  return (
    <BotConfigProvider value={config}>
      <KeepHistory chatPath={config.chatPath} />
      <FocusComposerOnArrival />
      <ThreadPrimitive.Root className="flex h-full flex-col">
        <AuiIf condition={(s) => s.thread.isEmpty}>
          <div
            data-bot-start
            className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-8"
          >
            <div className="w-full max-w-[720px]">
              <div className="mb-6 text-center">
                <h1 className="font-heading text-4xl font-extrabold tracking-tight text-balance text-foreground-heading max-md:text-2xl">
                  {config.name}
                </h1>
                <div className="mt-2">
                  <AiLabel />
                </div>
                {config.greeting && (
                  <p className="mx-auto mt-2 max-w-xl text-pretty text-foreground-muted">
                    {config.greeting}
                  </p>
                )}
              </div>
              {/* As on /chat: no padding of its own, and the AI note stays for the answer view. */}
              <div className="[&>div]:px-0 [&>div]:pb-0! [&>div>p.text-center]:hidden [&_form.composer-root]:shadow-sm">
                <NotebookComposer
                  publicSurface
                  placeholder={PLACEHOLDER}
                  inputLabel={`Frage an ${config.name}`}
                />
              </div>
              <StartSuggestions suggestions={config.suggestions} />
              <PrivacyNote />
            </div>
          </div>
        </AuiIf>

        <AuiIf condition={(s) => !s.thread.isEmpty}>
          <ThreadPrimitive.Viewport className="flex flex-1 flex-col items-center overflow-y-auto scroll-smooth">
            <div className="sticky top-0 z-10 flex w-full max-w-[48rem] items-center justify-between gap-2 bg-background/90 px-4 py-1.5 backdrop-blur">
              <AiLabel />
              <button
                type="button"
                onClick={() => {
                  clearHistory(config.chatPath);
                  window.location.reload();
                }}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-sm text-foreground-muted hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Neues Gespräch
              </button>
            </div>
            <div className="w-full max-w-[48rem] flex-1 px-4 pt-2 pb-4">
              <h1 className="sr-only">{config.name}</h1>
              <ThreadPrimitive.Messages
                components={{
                  UserMessage: GruenOMatUserMessage,
                  AssistantMessage: BotAssistantMessage,
                }}
              />
            </div>
            <div className="sticky bottom-0 w-full max-w-[48rem] bg-background px-4 pb-4 [&>div]:px-0 [&>div>p.text-center]:hidden">
              <NotebookComposer
                publicSurface
                placeholder={PLACEHOLDER}
                inputLabel={`Frage an ${config.name}`}
              />
            </div>
          </ThreadPrimitive.Viewport>
        </AuiIf>
        <AnswerAnnouncer />
      </ThreadPrimitive.Root>
    </BotConfigProvider>
  );
}
