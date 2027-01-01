import { apiErrorFromResponse, getContractsClient } from '@gruenerator/shared/api';
import { projectChatThreads } from '@gruenerator/shared/groups';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

const MINUTE = 60_000;
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 24 * 60 * MINUTE],
  ['hour', 60 * MINUTE],
  ['minute', MINUTE],
];

/** „vor 2 Stunden", „gestern" — grob genug für eine Chat-Liste. */
export function formatRelativeDate(iso: string, now: number = Date.now()): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const diff = time - now;
  const rtf = new Intl.RelativeTimeFormat('de', { numeric: 'auto' });
  if (Math.abs(diff) < MINUTE) return 'gerade eben';
  if (Math.abs(diff) >= 7 * 24 * 60 * MINUTE) {
    return new Date(time).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  }
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return '';
}

/**
 * Die Chats eines Projekts, die die Person sehen darf — für das
 * Widget „Chats“ und das Menü „Zuletzt" unter dem Composer (ein Cache für beide).
 */
export function useProjectChats(groupId: string) {
  const { data, isPending, refetch } = useQuery({
    queryKey: ['space-chats', groupId],
    queryFn: async () => {
      const res = await getContractsClient().threads.list({ query: {} });
      // Werfen statt `[]`: eine leere Liste würde sonst als Erfolg gecacht.
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Die Chats konnten nicht geladen werden.');
      return projectChatThreads(res.body, groupId);
    },
    // Neue Chats entstehen in /chat, während diese Liste abgebaut ist — das
    // Event unten hört dann niemand. Beim Zurückkommen deshalb immer neu laden
    // (der Cache steht sofort da), statt bis zu 5 min (staleTime) Altes zu zeigen.
    refetchOnMount: 'always',
    // Der Fehler steht unten in der Liste, kein Toast dazu.
    meta: { silent: true },
  });

  // Refresh when a chat is filed into / removed from a Space (event from the
  // chat-side MoveToSpaceDialog, which has no access to this query client).
  useEffect(() => {
    const onChanged = () => void refetch();
    window.addEventListener('gruenerator:space-threads-changed', onChanged);
    return () => window.removeEventListener('gruenerator:space-threads-changed', onChanged);
  }, [refetch]);

  return {
    threads: data ?? [],
    // Ohne Daten (erster Abruf läuft oder schlug fehl) gibt es keine Zahl und kein
    // „Noch keine Chats"; ein fehlgeschlagener Hintergrund-Abruf lässt den Cache stehen.
    loaded: data !== undefined,
    isPending,
    refetch,
  };
}

type ProjectChat = ReturnType<typeof useProjectChats>['threads'][number];

export function chatHref(t: ProjectChat): string {
  return `/chat/${t.slugSuffix ? buildChatThreadSlug(t.title, t.slugSuffix) : t.id}`;
}

/** Team-Chat oder privat. */
export function ChatAccessBadge({ thread: t }: { thread: ProjectChat }) {
  const isTeam = t.teamShared === true || t.accessType === 'group';
  const isOwn = !t.accessType || t.accessType === 'owner';
  return isTeam ? (
    <span className="shrink-0 rounded-full bg-background-alt px-2 py-0.5 text-xs font-medium text-foreground">
      Team
    </span>
  ) : isOwn ? (
    <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
      Privat
    </span>
  ) : null;
}
