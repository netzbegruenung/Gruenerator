import {
  AssistantRuntimeProvider,
  AuiProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useExternalStoreRuntime,
  type AppendMessage,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import { MarkdownContent } from '@gruenerator/chat';
import { type SupportMessage } from '@gruenerator/contracts';
import { Dialog, DialogContent, DialogTitle } from '@gruenerator/ui';
import { ArrowUp, ImageIcon, Loader2 } from 'lucide-react';
import { useCallback, useMemo, useState, type JSX, type ReactNode } from 'react';

import { CURRENT_PRODUCT } from '../../config/product';

import { useSupportAttachment } from './supportQueries';

import { cn } from '@/utils/cn';

/**
 * One support thread, rendered with the same assistant-ui primitives and bubble
 * styling as the AI chat. The messages come from TanStack Query through
 * `useExternalStoreRuntime`; nothing here talks to a model. The viewer's own
 * messages sit right (role `user`), the other side's left (role `assistant`).
 *
 * The chat package's `UserMessage`/`AssistantMessage` are not reused: they read
 * the AI chat's stores (role badge „Als …", edit rights, tool cards).
 */

export type SupportViewer = 'user' | 'admin';

interface MessageCustom {
  attachmentId: string | null;
  senderLabel: string | null;
  pageLabel: string | null;
  /** Follows a message of the same side: sits closer to it. */
  continued: boolean;
}

interface SupportThreadProps {
  viewer: SupportViewer;
  messages: readonly SupportMessage[];
  onSend: (text: string) => Promise<unknown>;
  sending: boolean;
  /** Shown above the composer while the chat is still empty. */
  emptyState?: ReactNode;
  /** Extra controls left of the send button (e.g. the screenshot toggle). */
  composerAddon?: ReactNode;
  /** Shown inside the composer above the input, e.g. the attached screenshot. */
  composerPreview?: ReactNode;
  placeholder?: string;
  /** Narrow surface (the panel): the AI chat's compact bubble and text size. */
  compact?: boolean;
  className?: string;
}

/** Ids of messages that open a run of one side: only these carry the sender label. */
function runStarts(messages: readonly SupportMessage[]): ReadonlySet<string> {
  const ids = new Set<string>();
  messages.forEach((m, i) => {
    if (i === 0 || messages[i - 1].role !== m.role) ids.add(m.id);
  });
  return ids;
}

function convert(viewer: SupportViewer, starts: ReadonlySet<string>) {
  return (m: SupportMessage): ThreadMessageLike => {
    const own = m.role === viewer;
    const labelled = !own && m.role === 'admin' && starts.has(m.id);
    const custom: MessageCustom = {
      attachmentId: m.attachmentId,
      senderLabel: labelled ? (m.senderName ?? `${CURRENT_PRODUCT.name}-Support`) : null,
      pageLabel: viewer === 'admin' && m.pageContext ? m.pageContext.pathname : null,
      continued: !starts.has(m.id),
    };
    return {
      id: m.id,
      role: own ? 'user' : 'assistant',
      content: [{ type: 'text', text: m.body }],
      createdAt: new Date(m.createdAt),
      metadata: { custom: { ...custom } },
    };
  };
}

const timeFormat = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function useMessageMeta() {
  const createdAt = useAuiState((s) => s.message.createdAt);
  const custom = useAuiState((s) => s.message.metadata.custom) as Partial<MessageCustom>;
  const text = useAuiState((s) => {
    const part = s.message.content.find((p) => p.type === 'text');
    return part?.type === 'text' ? part.text : '';
  });
  return { createdAt, custom, text };
}

/** WhatsApp-style preview: a small crop from the top of the page, tap to enlarge. */
function ScreenshotThumb({ id, viewer }: { id: string; viewer: SupportViewer }) {
  const [enlarged, setEnlarged] = useState(false);
  const shot = useSupportAttachment(viewer, id);

  if (shot.isPending) {
    return <div className="h-40 w-32 animate-pulse rounded-xl bg-background/60" aria-hidden />;
  }
  if (shot.isError) {
    return (
      <button
        type="button"
        onClick={() => void shot.refetch()}
        className="flex w-fit items-center gap-1.5 rounded-full bg-background/60 px-2.5 py-1 text-xs text-foreground-muted hover:text-foreground"
      >
        <ImageIcon className="size-3.5" aria-hidden />
        Screenshot nicht ladbar – erneut versuchen
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setEnlarged(true)}
        aria-label="Screenshot vergrößern"
        className="block overflow-hidden rounded-xl ring-1 ring-border transition-opacity hover:opacity-90"
      >
        <img src={shot.data} alt="" className="h-40 w-32 object-cover object-top" />
      </button>
      <Dialog open={enlarged} onOpenChange={setEnlarged}>
        <DialogContent className="max-w-[95vw] border-0 bg-transparent p-2 shadow-none sm:max-w-[95vw]">
          <DialogTitle className="sr-only">Screenshot</DialogTitle>
          <img
            src={shot.data}
            alt="Screenshot der Seite, von der die Nachricht kam"
            className="mx-auto max-h-[88vh] w-auto max-w-full rounded-md object-contain"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function makeMessageComponents(viewer: SupportViewer, compact: boolean) {
  function OwnMessage() {
    const { createdAt, custom, text } = useMessageMeta();
    return (
      <MessagePrimitive.Root
        className={cn('group flex w-full min-w-0 justify-end', custom.continued && '-mt-3')}
      >
        <div className="max-w-[85%]">
          <div
            className={cn(
              'bg-user-bubble text-foreground',
              compact ? 'rounded-2xl px-3 py-2 text-[13px]' : 'rounded-3xl px-4 py-3'
            )}
          >
            {custom.attachmentId && (
              <div className="mb-2">
                <ScreenshotThumb id={custom.attachmentId} viewer={viewer} />
              </div>
            )}
            <div className="whitespace-pre-wrap break-words">{text}</div>
          </div>
          <p className="mt-1 text-right text-xs text-foreground-muted">
            {timeFormat.format(createdAt)}
          </p>
        </div>
      </MessagePrimitive.Root>
    );
  }

  function PeerMessage() {
    const { createdAt, custom, text } = useMessageMeta();
    return (
      <MessagePrimitive.Root
        className={cn('group flex w-full min-w-0 items-start', custom.continued && '-mt-3')}
      >
        <div className="min-w-0 flex-1">
          {custom.senderLabel && (
            <p className="mb-1 text-xs font-medium text-primary-700 dark:text-primary-300">
              {custom.senderLabel}
            </p>
          )}
          <div
            className={cn(
              'prose prose-sm max-w-none break-words text-foreground dark:prose-invert',
              compact && 'text-[13px]'
            )}
          >
            <MarkdownContent content={text} />
          </div>
          {custom.attachmentId && (
            <div className="mt-2">
              <ScreenshotThumb id={custom.attachmentId} viewer={viewer} />
            </div>
          )}
          <p className="mt-1 text-xs text-foreground-muted">
            {timeFormat.format(createdAt)}
            {custom.pageLabel && <span> · von {custom.pageLabel}</span>}
          </p>
        </div>
      </MessagePrimitive.Root>
    );
  }

  return { UserMessage: OwnMessage, AssistantMessage: PeerMessage };
}

export function SupportThread(props: SupportThreadProps): JSX.Element {
  // Own runtime context, even if a chat runtime is mounted further up.
  return (
    <AuiProvider value={null}>
      <SupportThreadInner {...props} />
    </AuiProvider>
  );
}

function SupportThreadInner({
  viewer,
  messages,
  onSend,
  sending,
  emptyState,
  composerAddon,
  composerPreview,
  placeholder = 'Nachricht schreiben…',
  compact = false,
  className,
}: SupportThreadProps): JSX.Element {
  const starts = useMemo(() => runStarts(messages), [messages]);
  const convertMessage = useMemo(() => convert(viewer, starts), [viewer, starts]);
  const onNew = useCallback(
    async (message: AppendMessage) => {
      const text = message.content
        .map((part) => (part.type === 'text' ? part.text : ''))
        .join('\n')
        .trim();
      if (text) await onSend(text);
    },
    [onSend]
  );

  const runtime = useExternalStoreRuntime<SupportMessage>({
    messages,
    convertMessage,
    onNew,
    isRunning: sending,
  });
  const components = useMemo(() => makeMessageComponents(viewer, compact), [viewer, compact]);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root className={cn('flex min-h-0 flex-1 flex-col', className)}>
        <ThreadPrimitive.Viewport className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="flex flex-grow flex-col gap-5 px-4 py-4">
            {messages.length === 0 && emptyState}
            <ThreadPrimitive.Messages components={components} />
          </div>
        </ThreadPrimitive.Viewport>
        <div className="px-3 pt-1 pb-3">
          <ComposerPrimitive.Root className="rounded-2xl border border-border bg-surface px-2">
            {composerPreview && <div className="px-1 pt-2">{composerPreview}</div>}
            <div className="flex items-end gap-1">
              <ComposerPrimitive.Input
                aria-label={
                  viewer === 'admin' ? 'Antwort an die Person' : 'Nachricht an den Support'
                }
                placeholder={placeholder}
                rows={1}
                autoFocus
                className="max-h-40 min-h-11 flex-grow resize-none overflow-y-auto bg-transparent px-2 py-3 text-sm text-foreground outline-none placeholder:text-foreground-muted"
              />
              <div className="flex items-center gap-1 pb-2">
                {composerAddon}
                <ComposerPrimitive.Send
                  aria-label="Senden"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-opacity disabled:opacity-30"
                >
                  {sending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <ArrowUp className="size-4" aria-hidden />
                  )}
                </ComposerPrimitive.Send>
              </div>
            </div>
          </ComposerPrimitive.Root>
        </div>
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  );
}
