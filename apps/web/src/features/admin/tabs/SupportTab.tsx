import {
  type AdminSupportThreadSummary,
  type SupportMessage,
  type SupportThreadStatus,
} from '@gruenerator/contracts';
import { Popover, PopoverContent, PopoverTrigger, toast } from '@gruenerator/ui';
import { ArrowLeft, CheckCircle2, Info, Loader2, RotateCcw } from 'lucide-react';
import { useCallback, useState, type JSX } from 'react';
import { Link, useParams } from 'react-router-dom';

import {
  useAdminSetThreadStatus,
  useAdminSupportReply,
  useAdminSupportThread,
  useAdminSupportThreads,
} from '../../support/supportQueries';
import { SupportThread } from '../../support/SupportThread';
import { SupportIssueControl } from '../components/SupportIssueDialog';

import { cn } from '@/utils/cn';

const dateFormat = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function personLabel(thread: AdminSupportThreadSummary): string {
  return thread.userName ?? thread.userEmail ?? 'Unbekannte Person';
}

const STATUS_TABS: { value: SupportThreadStatus; label: string }[] = [
  { value: 'open', label: 'Offen' },
  { value: 'resolved', label: 'Erledigt' },
];

function StatusSwitch({
  value,
  onChange,
}: {
  value: SupportThreadStatus;
  onChange: (next: SupportThreadStatus) => void;
}) {
  return (
    <div className="border-b border-border p-2">
      <div role="group" aria-label="Anliegen filtern" className="flex rounded-lg bg-muted p-0.5">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={value === tab.value}
            onClick={() => onChange(tab.value)}
            className={cn(
              'flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              value === tab.value
                ? 'bg-background text-foreground shadow-sm'
                : 'text-foreground-muted hover:text-foreground'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ThreadList({
  threads,
  activeId,
  status,
}: {
  threads: readonly AdminSupportThreadSummary[];
  activeId: string | null;
  status: SupportThreadStatus;
}) {
  if (threads.length === 0) {
    return (
      <p className="p-4 text-sm text-foreground-muted">
        {status === 'open' ? 'Keine offenen Anliegen.' : 'Noch nichts erledigt.'}
      </p>
    );
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-px p-2">
      {threads.map((thread) => (
        <li key={thread.id}>
          <Link
            to={`/admin/support/${thread.id}`}
            aria-current={thread.id === activeId ? 'page' : undefined}
            className={cn(
              'block rounded-md px-3 py-2.5 no-underline hover:bg-hover-alt',
              thread.id === activeId && 'bg-grey-100 dark:bg-grey-800'
            )}
          >
            <div className="flex items-baseline gap-2">
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-sm text-foreground',
                  thread.unread && 'font-semibold'
                )}
              >
                {thread.title}
              </span>
              {thread.lastMessageAt && (
                <span className="shrink-0 text-xs text-foreground-muted">
                  {dateFormat.format(new Date(thread.lastMessageAt))}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate text-foreground-muted">
                {personLabel(thread)}
              </span>
              {thread.unanswered && (
                <span className="flex shrink-0 items-center gap-1.5 font-medium text-primary-700 dark:text-primary-300">
                  {thread.unread && (
                    <span className="size-1.5 rounded-full bg-primary-600" aria-hidden />
                  )}
                  Unbeantwortet
                  {thread.unread && <span className="sr-only">, ungelesen</span>}
                </span>
              )}
            </div>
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

function ThreadPane({ threadId }: { threadId: string }) {
  const { data, isPending, isError, refetch } = useAdminSupportThread(threadId);
  const reply = useAdminSupportReply(threadId);
  const setStatus = useAdminSetThreadStatus(threadId);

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
        Das Anliegen konnte nicht geladen werden.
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
  const resolved = data.thread.status === 'resolved';
  const StatusIcon = resolved ? RotateCcw : CheckCircle2;
  return (
    <>
      <div className="flex items-start gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <Link
            to="/admin/support"
            className="mb-1 inline-flex items-center gap-1 text-xs text-foreground-muted no-underline hover:text-foreground lg:hidden"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> Alle Anliegen
          </Link>
          <h2 className="m-0 truncate text-sm font-semibold text-foreground">
            {data.thread.title}
          </h2>
          <div className="mt-0.5 flex items-center gap-1 text-xs text-foreground-muted">
            <span className="min-w-0 truncate">{personLabel(data.thread)}</span>
            {(data.thread.userEmail || ctx) && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Infos zur Person und zur Seite"
                    className="rounded-full p-0.5 hover:bg-hover-alt hover:text-foreground"
                  >
                    <Info className="size-3.5" aria-hidden />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 text-xs">
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                    {data.thread.userEmail && (
                      <>
                        <dt className="text-foreground-muted">E-Mail</dt>
                        <dd className="min-w-0 break-all">
                          <a href={`mailto:${data.thread.userEmail}`} className="hover:underline">
                            {data.thread.userEmail}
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
                        <dd className="min-w-0 break-words text-foreground-muted">
                          {ctx.userAgent}
                        </dd>
                      </>
                    )}
                  </dl>
                </PopoverContent>
              </Popover>
            )}
          </div>
        </div>
        <SupportIssueControl
          threadId={threadId}
          githubIssue={data.thread.githubIssue}
          enabled={data.issueToolEnabled}
        />
        <button
          type="button"
          disabled={setStatus.isPending}
          aria-label={resolved ? 'Anliegen wieder öffnen' : 'Anliegen als erledigt markieren'}
          onClick={() =>
            setStatus.mutate(resolved ? 'open' : 'resolved', {
              onError: () => toast.error('Der Status konnte nicht geändert werden.'),
            })
          }
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-hover-alt disabled:opacity-50"
        >
          <StatusIcon className="size-3.5" aria-hidden />
          {resolved ? 'Wieder öffnen' : 'Erledigt'}
        </button>
      </div>
      <SupportThread
        key={threadId}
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
  const threadId = documentId ?? null;
  const [status, setStatus] = useState<SupportThreadStatus>('open');
  const { data: threads, isPending, isError } = useAdminSupportThreads(status);

  return (
    // Same height as the sticky admin sidebar next to it, so both end on one line.
    <div className="flex h-[calc(100dvh-3rem)] overflow-hidden rounded-lg border border-border bg-background max-md:h-[calc(100dvh-8rem)]">
      <h1 className="sr-only">Support</h1>
      <nav
        aria-label="Anliegen"
        className={cn(
          'w-full shrink-0 flex-col border-r border-border lg:flex lg:w-80',
          threadId ? 'hidden' : 'flex'
        )}
      >
        <StatusSwitch value={status} onChange={setStatus} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {isPending ? (
            <p className="p-4 text-sm text-foreground-muted">Wird geladen…</p>
          ) : isError ? (
            <p className="p-4 text-sm text-foreground-muted">
              Die Anliegen konnten nicht geladen werden.
            </p>
          ) : (
            <ThreadList threads={threads} activeId={threadId} status={status} />
          )}
        </div>
      </nav>
      <section
        aria-label="Verlauf"
        className={cn('min-w-0 flex-1 flex-col', threadId ? 'flex' : 'hidden lg:flex')}
      >
        {threadId ? (
          <ThreadPane threadId={threadId} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-foreground-muted">
            Wähle links ein Anliegen aus.
          </div>
        )}
      </section>
    </div>
  );
}
