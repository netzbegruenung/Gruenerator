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

import { fetchSupportAttachment } from './supportQueries';

import { cn } from '@/utils/cn';

/**
 * One Support-Chat, rendered with the same assistant-ui primitives and bubble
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
  placeholder?: string;
  className?: string;
}

function convert(viewer: SupportViewer) {
  return (m: SupportMessage): ThreadMessageLike => {
    const own = m.role === viewer;
    const custom: MessageCustom = {
      attachmentId: m.attachmentId,
      senderLabel: own ? null : m.role === 'admin' ? (m.senderName ?? 'Grünerator-Support') : null,
      pageLabel: viewer === 'admin' && m.pageContext ? m.pageContext.pathname : null,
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

function ScreenshotLink({ id, viewer }: { id: string; viewer: SupportViewer }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setLoading(true);
    setFailed(false);
    try {
      setDataUrl(await fetchSupportAttachment(viewer, id));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => void open()}
        className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-background/60 px-2.5 py-1 text-xs text-foreground-muted hover:text-foreground"
      >
        {loading ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <ImageIcon className="size-3.5" aria-hidden />
        )}
        {failed ? 'Screenshot nicht ladbar – erneut versuchen' : 'Screenshot ansehen'}
      </button>
      <Dialog open={dataUrl !== null} onOpenChange={(o) => !o && setDataUrl(null)}>
        <DialogContent className="max-w-[95vw] border-0 bg-transparent p-2 shadow-none sm:max-w-[95vw]">
          <DialogTitle className="sr-only">Screenshot</DialogTitle>
          {dataUrl && (
            <img
              src={dataUrl}
              alt="Screenshot der Seite, von der die Nachricht kam"
              className="mx-auto max-h-[88vh] w-auto max-w-full rounded-md object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function makeMessageComponents(viewer: SupportViewer) {
  function OwnMessage() {
    const { createdAt, custom, text } = useMessageMeta();
    return (
      <MessagePrimitive.Root className="group flex w-full min-w-0 justify-end">
        <div className="max-w-[85%]">
          <div className="whitespace-pre-wrap break-words rounded-3xl bg-user-bubble px-4 py-3 text-foreground">
            {text}
            {custom.attachmentId && <ScreenshotLink id={custom.attachmentId} viewer={viewer} />}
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
      <MessagePrimitive.Root className="group flex w-full min-w-0 items-start">
        <div className="min-w-0 flex-1">
          {custom.senderLabel && (
            <p className="mb-1 text-xs font-medium text-primary-700 dark:text-primary-300">
              {custom.senderLabel}
            </p>
          )}
          <div className="prose prose-sm max-w-none break-words text-foreground dark:prose-invert">
            <MarkdownContent content={text} />
          </div>
          {custom.attachmentId && <ScreenshotLink id={custom.attachmentId} viewer={viewer} />}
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
  placeholder = 'Nachricht schreiben…',
  className,
}: SupportThreadProps): JSX.Element {
  const convertMessage = useMemo(() => convert(viewer), [viewer]);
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
  const components = useMemo(() => makeMessageComponents(viewer), [viewer]);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root className={cn('flex min-h-0 flex-1 flex-col', className)}>
        <ThreadPrimitive.Viewport className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="flex flex-grow flex-col gap-5 px-4 py-4">
            {messages.length === 0 && emptyState}
            <ThreadPrimitive.Messages components={components} />
          </div>
        </ThreadPrimitive.Viewport>
        <div className="border-t border-border p-3">
          <ComposerPrimitive.Root className="flex items-end gap-1 rounded-2xl border border-border bg-surface px-2">
            <ComposerPrimitive.Input
              aria-label="Nachricht an den Support"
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
          </ComposerPrimitive.Root>
        </div>
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  );
}
