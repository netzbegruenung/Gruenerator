import { AuiIf, ThreadPrimitive, useAuiState } from '@assistant-ui/react';
import { NotebookComposer } from '@gruenerator/chat';
import { MessageCircleQuestion, RotateCcw } from 'lucide-react';
import { useEffect } from 'react';

import { GruenOMatUserMessage } from '../components/GruenOMatUserMessage';

import { BotAssistantMessage, BotConfigProvider } from './BotAssistantMessage';
import { type BotConfig } from './botConfig';
import { clearHistory, saveHistory, type ThreadMessageView } from './botHistory';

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
                {config.greeting && (
                  <p className="mx-auto mt-2 max-w-xl text-pretty text-foreground-muted">
                    {config.greeting}
                  </p>
                )}
              </div>
              {/* As on /chat: no padding of its own, and the AI note stays for the answer view. */}
              <div className="[&>div]:px-0 [&>div]:pb-0! [&>div>p.text-center]:hidden [&_form.composer-root]:shadow-sm">
                <NotebookComposer placeholder={PLACEHOLDER} />
              </div>
              <StartSuggestions suggestions={config.suggestions} />
            </div>
          </div>
        </AuiIf>

        <AuiIf condition={(s) => !s.thread.isEmpty}>
          <ThreadPrimitive.Viewport className="flex flex-1 flex-col items-center overflow-y-auto scroll-smooth">
            <div className="sticky top-0 z-10 flex w-full max-w-[48rem] justify-end bg-background/90 px-4 py-1.5 backdrop-blur">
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
              <NotebookComposer placeholder={PLACEHOLDER} />
            </div>
          </ThreadPrimitive.Viewport>
        </AuiIf>
      </ThreadPrimitive.Root>
    </BotConfigProvider>
  );
}
