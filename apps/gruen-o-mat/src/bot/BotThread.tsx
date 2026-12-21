import { AuiIf, ThreadPrimitive } from '@assistant-ui/react';
import { NotebookComposer } from '@gruenerator/chat';

import { GruenOMatUserMessage } from '../components/GruenOMatUserMessage';

import { BotAssistantMessage, BotConfigProvider } from './BotAssistantMessage';
import { type BotConfig } from './botConfig';
import { BotSuggestionsMenu } from './BotSuggestionsMenu';

const PLACEHOLDER = 'Stell deine Frage …';

/**
 * The Chatbot's thread. Empty, it looks like the Grünerator's own `/chat` start: name and
 * greeting in the middle, the composer right below, „Vorschläge" under it. Once asked, the
 * Grün-O-Mat's messages run above a composer at the bottom.
 */
export function BotThread({ config }: { config: BotConfig }) {
  return (
    <BotConfigProvider value={config}>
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
              <div className="mt-1 flex items-center empty:hidden">
                <BotSuggestionsMenu suggestions={config.suggestions} />
              </div>
            </div>
          </div>
        </AuiIf>

        <AuiIf condition={(s) => !s.thread.isEmpty}>
          <ThreadPrimitive.Viewport className="flex flex-1 flex-col items-center overflow-y-auto scroll-smooth">
            <div className="w-full max-w-[48rem] flex-1 px-4 pt-8 pb-4">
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
