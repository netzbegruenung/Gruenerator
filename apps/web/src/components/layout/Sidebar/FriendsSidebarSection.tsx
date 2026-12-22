import { type FriendId, type FriendSummary } from '@gruenerator/contracts';
import { FRIEND_SVG_INNER, FRIENDS } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Switch,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';

import { menuLinkClass } from './sidebarStyles';

/**
 * „Friends“ über der Chat-Liste: je Friend genau ein dauerhafter Thread. Die
 * Threads stehen absichtlich nicht in der normalen Liste (der Server filtert
 * `friend_id`), deshalb liest dieser Abschnitt `/api/friends` selbst.
 *
 * Solange `FRIENDS_ADMIN_ONLY` (API) gilt, nur für Instanz-Admins.
 */
const FRIENDS_KEY = ['friends'] as const;

const OUTCOME_LABEL = {
  posted: 'Geschrieben',
  silent: 'Geschwiegen',
  failed: 'Fehlgeschlagen',
} as const;

function useFriends(enabled: boolean) {
  return useQuery({
    queryKey: FRIENDS_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await getContractsClient().friends.list();
      if (res.status !== 200) throw new Error('friends list failed');
      return res.body.friends;
    },
  });
}

function FriendActivityDialog({
  friendId,
  title,
  summary,
  onClose,
}: {
  friendId: FriendId;
  title: string;
  summary: FriendSummary | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const proactive = summary?.proactive ?? true;
  const toggle = useMutation({
    mutationFn: async (next: boolean) => {
      const res = await getContractsClient().friends.settings({
        params: { friendId },
        body: { proactive: next },
      });
      if (res.status !== 200) throw new Error('Die Einstellung ließ sich nicht speichern.');
      return res.body;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_KEY });
    },
  });
  const activityKey = ['friends', friendId, 'activity'];
  const activity = useQuery({
    queryKey: activityKey,
    queryFn: async () => {
      const res = await getContractsClient().friends.activity({ params: { friendId } });
      if (res.status !== 200) throw new Error('friend activity failed');
      return res.body.entries;
    },
  });
  const run = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().friends.run({
        params: { friendId },
        body: { force: true },
      });
      if (res.status === 200) return res.body;
      throw new Error(res.status === 409 ? res.body.message : 'Nachsehen ist fehlgeschlagen.');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_KEY });
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Aktivität: {title}</DialogTitle>
          <DialogDescription>
            Einmal am Tag sieht der Friend nach, ob es einen Anlass gibt, dir zu schreiben. Meist
            schweigt er. Mit 👍/👎 unter seinen Nachrichten sagst du ihm, was du sehen willst.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
            <span className="flex flex-col">
              <span className="font-medium">Meldet sich von selbst</span>
              <span className="text-foreground-muted">
                {proactive
                  ? 'Schreibt dir, wenn es einen Anlass gibt.'
                  : summary?.pausedReason === 'failures'
                    ? 'Pausiert: das Nachsehen ist mehrmals fehlgeschlagen.'
                    : 'Aus. Antwortet nur, wenn du schreibst.'}
              </span>
            </span>
            <Switch
              checked={toggle.isPending ? toggle.variables : proactive}
              onCheckedChange={(checked) => toggle.mutate(checked)}
              disabled={toggle.isPending}
              aria-label={`${title} meldet sich von selbst`}
            />
          </label>
          {toggle.isError && <p className="text-foreground-muted">{toggle.error.message}</p>}
          <button
            type="button"
            onClick={() => run.mutate()}
            disabled={run.isPending}
            className="self-start rounded-md border border-border px-3 py-1.5 font-medium hover:bg-black/[0.04] disabled:opacity-60 dark:hover:bg-white/[0.06]"
          >
            {run.isPending ? 'Sieht nach …' : 'Jetzt nachsehen'}
          </button>
          {run.isError && <p className="text-foreground-muted">{run.error.message}</p>}
          {activity.isPending && <p className="text-foreground-muted">Lädt …</p>}
          {activity.isError && (
            <p className="text-foreground-muted">Die Aktivität ist gerade nicht lesbar.</p>
          )}
          {activity.data?.length === 0 && <p className="text-foreground-muted">Noch kein Lauf.</p>}
          {activity.data && activity.data.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {activity.data.map((entry) => (
                <li key={entry.day} className="flex flex-col">
                  <span className="font-medium">
                    {new Date(`${entry.day}T12:00:00Z`).toLocaleDateString('de-DE', {
                      day: 'numeric',
                      month: 'short',
                    })}
                    {' · '}
                    {OUTCOME_LABEL[entry.outcome]}
                    {entry.feedback === 'negative' && (
                      <ThumbsDown
                        className="ml-1.5 inline h-3 w-3"
                        aria-label="Du fandest das nicht hilfreich"
                      />
                    )}
                    {entry.feedback === 'positive' && (
                      <ThumbsUp
                        className="ml-1.5 inline h-3 w-3"
                        aria-label="Du fandest das hilfreich"
                      />
                    )}
                  </span>
                  {entry.reason && <span className="text-foreground-muted">{entry.reason}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** `onNavigate` is the sidebar's link handler: it navigates and closes the mobile sheet. */
export function FriendsSidebarSection({ onNavigate }: { onNavigate: (path: string) => void }) {
  const canSee = useCanSeeAdminTools();
  const friends = useFriends(canSee);
  const location = useLocation();
  const queryClient = useQueryClient();
  const [activityFor, setActivityFor] = useState<FriendId | null>(null);

  const open = useMutation({
    mutationFn: async (friendId: FriendId) => {
      const res = await getContractsClient().friends.thread({ params: { friendId } });
      if (res.status !== 200) throw new Error('friend thread failed');
      return res.body;
    },
    onSuccess: (thread) => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_KEY });
      onNavigate(`/chat/${buildChatThreadSlug(thread.threadTitle, thread.slugSuffix)}`);
    },
  });

  if (!canSee) return null;

  const byId = new Map((friends.data ?? []).map((f) => [f.id, f]));
  const activityFriend = FRIENDS.find((f) => f.id === activityFor);

  return (
    <section aria-label="Friends" className="mt-2 px-2">
      <div className="px-3 py-1 text-xs font-medium text-grey-500">Friends</div>
      {FRIENDS.map((friend) => {
        const summary = byId.get(friend.id) ?? null;
        const active = !!summary?.slugSuffix && location.pathname.endsWith(summary.slugSuffix);
        return (
          <div key={friend.id} className="group/friend relative flex items-center">
            <button
              type="button"
              onClick={() => open.mutate(friend.id)}
              disabled={open.isPending}
              aria-current={active ? 'page' : undefined}
              className={`${menuLinkClass(active)} !mx-0 w-full pr-9 text-left text-sm`}
            >
              <svg
                aria-hidden="true"
                viewBox="8 2 104 116"
                className="size-6 shrink-0"
                dangerouslySetInnerHTML={{ __html: FRIEND_SVG_INNER[friend.id] }}
              />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate">{friend.title}</span>
                <span className="truncate text-xs text-foreground-muted">{friend.subtitle}</span>
              </span>
              {summary?.proactive === false && (
                <span className="shrink-0 text-xs text-grey-500">
                  {summary.pausedReason === 'failures' ? 'gestört' : 'still'}
                </span>
              )}
              {summary?.unread && (
                <span className="size-2 shrink-0 rounded-full bg-primary-600 dark:bg-primary-400">
                  <span className="sr-only">Neue Nachricht</span>
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActivityFor(friend.id)}
              aria-label={`Aktivität von ${friend.title}`}
              className="absolute right-1 flex size-7 items-center justify-center rounded-md text-grey-500 opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/friend:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <Activity className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        );
      })}
      {activityFriend && (
        <FriendActivityDialog
          friendId={activityFriend.id}
          title={activityFriend.title}
          summary={byId.get(activityFriend.id) ?? null}
          onClose={() => setActivityFor(null)}
        />
      )}
    </section>
  );
}
