import { type AdminSupportChatSummary, type SupportMessage } from '@gruenerator/contracts';
import { Popover, PopoverContent, PopoverTrigger, toast } from '@gruenerator/ui';
import { ArrowLeft, Info, Loader2 } from 'lucide-react';
import { useCallback, type JSX } from 'react';
import { Link, useParams } from 'react-router-dom';

import {
  useAdminSupportChat,
  useAdminSupportChats,
  useAdminSupportReply,
} from '../../support/supportQueries';
import { SupportThread } from '../../support/SupportThread';

import { cn } from '@/utils/cn';

const dateFormat = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function personLabel(chat: AdminSupportChatSummary): string {
  return chat.userName ?? chat.userEmail ?? 'Unbekannte Person';
}

function ChatList({
  chats,
  activeId,
}: {
  chats: readonly AdminSupportChatSummary[];
  activeId: string | null;
}) {
  if (chats.length === 0) {
    return (
      <p className="p-4 text-sm text-foreground-muted">Noch keine Nachrichten an den Support.</p>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {chats.map((chat) => (
        <li key={chat.id}>
          <Link
            to={`/admin/support/${chat.id}`}
            aria-current={chat.id === activeId ? 'page' : undefined}
            className={cn(
              'block px-4 py-3 hover:bg-primary/5',
              chat.id === activeId && 'bg-primary/10'
            )}
          >
            <div className="flex items-center gap-2">
              {chat.unread && (
                <span className="size-2 shrink-0 rounded-full bg-primary-600" aria-hidden />
              )}
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-sm',
                  chat.unread ? 'font-semibold text-foreground' : 'text-foreground'
                )}
              >
                {personLabel(chat)}
              </span>
              {chat.lastMessageAt && (
                <span className="shrink-0 text-xs text-foreground-muted">
                  {dateFormat.format(new Date(chat.lastMessageAt))}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-foreground-muted">{chat.preview}</p>
            <p className="mt-1 text-xs">
              {chat.unanswered ? (
                <span className="font-medium text-primary-700 dark:text-primary-300">
                  Unbeantwortet
                  {chat.unread && <span className="sr-only">, ungelesen</span>}
                </span>
              ) : (
                <span className="text-foreground-muted">Beantwortet</span>
              )}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The page URL comes from the person's browser: only ever link http(s). */
function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function lastPageContext(messages: readonly SupportMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const ctx = messages[i].pageContext;
    if (ctx) return ctx;
  }
  return null;
}

function ChatPane({ chatId }: { chatId: string }) {
  const { data, isPending, isError, refetch } = useAdminSupportChat(chatId);
  const reply = useAdminSupportReply(chatId);

  const handleSend = useCallback(
    async (text: string) => {
      try {
        await reply.mutateAsync(text);
      } catch {
        toast.error('Die Antwort konnte nicht gesendet werden.');
      }
    },
    [reply]
  );

  if (isPending) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-foreground-muted">
        <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
        Wird geladen…
      </div>
    );
  }
  if (isError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-foreground-muted">
        Der Chat konnte nicht geladen werden.
        <button
          type="button"
          onClick={() => void refetch()}
          className="font-medium text-primary-600 hover:underline dark:text-primary-400"
        >
          Erneut versuchen
        </button>
      </div>
    );
  }

  const ctx = lastPageContext(data.messages);
  const pageHref = ctx ? safeHref(ctx.url) : null;
  return (
    <>
      <div className="border-b border-border px-4 py-3">
        <Link
          to="/admin/support"
          className="mb-1 inline-flex items-center gap-1 text-xs text-foreground-muted hover:text-foreground lg:hidden"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> Alle Chats
        </Link>
        <div className="flex items-center gap-1.5">
          <h2 className="text-sm font-semibold text-foreground">{personLabel(data.chat)}</h2>
          {(data.chat.userEmail || ctx) && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Infos zur Person und zur Seite"
                  className="rounded-full p-1 text-foreground-muted hover:bg-primary/5 hover:text-foreground"
                >
                  <Info className="size-4" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 text-xs">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                  {data.chat.userEmail && (
                    <>
                      <dt className="text-foreground-muted">E-Mail</dt>
                      <dd className="min-w-0 break-all">
                        <a href={`mailto:${data.chat.userEmail}`} className="hover:underline">
                          {data.chat.userEmail}
                        </a>
                      </dd>
                    </>
                  )}
                  {ctx && (
                    <>
                      <dt className="text-foreground-muted">Zuletzt auf</dt>
                      <dd className="min-w-0 break-all">
                        {pageHref ? (
                          <a
                            href={pageHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline"
                          >
                            {ctx.pathname}
                          </a>
                        ) : (
                          ctx.pathname
                        )}
                      </dd>
                      <dt className="text-foreground-muted">Fenster</dt>
                      <dd>{`${ctx.viewport.width}×${ctx.viewport.height}`}</dd>
                      <dt className="text-foreground-muted">Browser</dt>
                      <dd className="min-w-0 break-words text-foreground-muted">{ctx.userAgent}</dd>
                    </>
                  )}
                </dl>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>
      <SupportThread
        key={chatId}
        viewer="admin"
        messages={data.messages}
        onSend={handleSend}
        sending={reply.isPending}
        placeholder="Antwort schreiben…"
      />
    </>
  );
}

export default function SupportTab(): JSX.Element {
  const { documentId } = useParams<{ documentId?: string }>();
  const chatId = documentId ?? null;
  const { data: chats, isPending, isError } = useAdminSupportChats();

  return (
    // Same height as the sticky admin sidebar next to it, so both end on one line.
    <div className="flex h-[calc(100dvh-3rem)] overflow-hidden rounded-lg border border-border bg-background max-md:h-[calc(100dvh-8rem)]">
      <h1 className="sr-only">Support-Chat</h1>
      <nav
        aria-label="Support-Chats"
        className={cn(
          'w-full shrink-0 overflow-y-auto border-r border-border lg:block lg:w-80',
          chatId && 'hidden'
        )}
      >
        {isPending ? (
          <p className="p-4 text-sm text-foreground-muted">Wird geladen…</p>
        ) : isError ? (
          <p className="p-4 text-sm text-foreground-muted">
            Die Chats konnten nicht geladen werden.
          </p>
        ) : (
          <ChatList chats={chats} activeId={chatId} />
        )}
      </nav>
      <section
        aria-label="Chatverlauf"
        className={cn('min-w-0 flex-1 flex-col', chatId ? 'flex' : 'hidden lg:flex')}
      >
        {chatId ? (
          <ChatPane chatId={chatId} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-foreground-muted">
            Wähle links einen Chat aus.
          </div>
        )}
      </section>
    </div>
  );
}
