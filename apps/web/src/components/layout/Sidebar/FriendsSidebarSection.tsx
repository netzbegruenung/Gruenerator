import { requestFriendVisitNow, requestThreadListReload } from '@gruenerator/chat';
import { type FriendId, type FriendSummary } from '@gruenerator/contracts';
import { FRIEND_SVG_INNER, FRIENDS, getFriend } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY, useFriends } from '@gruenerator/shared/hooks';
import { berlinDay } from '@gruenerator/shared/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Switch,
  announce,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import { NavTooltip } from './NavTooltip';
import { menuLinkClass } from './sidebarStyles';

import { useOpenFriendChat } from '@/features/friends/useOpenFriendChat';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/cn';

/**
 * Soli und Groala als gewöhnliche Menüpunkte: je Friend genau ein dauerhafter Thread. Die
 * Threads stehen absichtlich nicht in der normalen Liste (der Server filtert
 * `friend_id`), deshalb liest dieser Abschnitt `/api/friends` selbst.
 *
 * Gezeichnet werden nur die Friends, die der Server nennt.
 */
const OUTCOME_LABEL = {
  posted: 'Geschrieben',
  silent: 'Geschwiegen',
  failed: 'Fehlgeschlagen',
} as const;

function FriendActivityDialog({
  friendId,
  summary,
  onClose,
  onOpenChat,
}: {
  friendId: FriendId;
  summary: FriendSummary | null;
  onClose: () => void;
  onOpenChat: () => void;
}) {
  const queryClient = useQueryClient();
  const { title, proactiveLabel, activityNote } = getFriend(friendId);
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
    // Groala soll das Briefing gleich schreiben, nicht erst beim nächsten Besuch.
    onSuccess: (_body, next) => {
      if (next && friendId === 'assistenz') requestFriendVisitNow();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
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
    onSuccess: (result) => {
      if (result.outcome === 'posted' || result.hinted) requestThreadListReload();
      if (result.hinted) announce(`${title} hat dir gerade geschrieben.`);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
    },
  });

  // Ein zweiter Lauf am Tag geht nur nach einem Fehlschlag oder als Admin (`force`).
  const isInstanceAdmin = useAuthStore((state) => state.user?.is_admin === true);
  const today = berlinDay(new Date());
  const doneToday =
    !isInstanceAdmin &&
    !!activity.data?.some((entry) => entry.day === today && entry.outcome !== 'failed');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Aktivität: {title}</DialogTitle>
          <DialogDescription>{activityNote}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
            <span className="flex flex-col">
              <span className="font-medium">Meldet sich von selbst</span>
              <span className="text-foreground-muted">
                {proactive
                  ? proactiveLabel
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
          {doneToday ? (
            <p className="text-foreground-muted">{title} hat heute schon nachgesehen.</p>
          ) : (
            <button
              type="button"
              onClick={() => run.mutate()}
              disabled={run.isPending || activity.isPending}
              className="self-start rounded-md border border-border px-3 py-1.5 font-medium hover:bg-black/[0.04] disabled:opacity-60 dark:hover:bg-white/[0.06]"
            >
              {run.isPending ? 'Sieht nach …' : 'Jetzt nachsehen'}
            </button>
          )}
          {run.isError && <p className="text-foreground-muted">{run.error.message}</p>}
          {/* Ohne Briefing steht unten „Geschwiegen“, im Chat liegt trotzdem etwas. */}
          {run.data?.hinted && (
            <p className="flex flex-wrap items-center gap-x-2">
              <span>{title} hat dir gerade geschrieben.</span>
              <button type="button" onClick={onOpenChat} className="font-medium underline">
                Chat öffnen
              </button>
            </p>
          )}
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

interface FriendsSidebarSectionProps {
  titleClass: string;
  collapsed: boolean;
  /** The sidebar's link handler: it navigates and closes the mobile sheet. */
  onNavigate: (path: string) => void;
}

export function FriendsSidebarSection({
  titleClass,
  collapsed,
  onNavigate,
}: FriendsSidebarSectionProps) {
  const friends = useFriends();
  const location = useLocation();
  const [activityFor, setActivityFor] = useState<FriendId | null>(null);
  const chat = useOpenFriendChat(onNavigate);

  const byId = new Map((friends.data ?? []).map((f) => [f.id, f]));
  const listed = FRIENDS.filter((f) => byId.has(f.id));
  if (listed.length === 0) return null;

  const activityFriend = FRIENDS.find((f) => f.id === activityFor);

  return (
    <div className="flex flex-col gap-0 p-0">
      {listed.map((friend) => {
        const summary = byId.get(friend.id)!;
        const active = !!summary.slugSuffix && location.pathname.endsWith(summary.slugSuffix);
        return (
          <div key={friend.id} className="group/friend relative flex flex-col">
            <NavTooltip label={friend.title} collapsed={collapsed}>
              <button
                type="button"
                onClick={() => chat.open(friend.id)}
                disabled={chat.isPending}
                aria-current={active ? 'page' : undefined}
                className={cn(menuLinkClass(active, false, collapsed), !collapsed && 'pr-10')}
              >
                {/* Larger than the 20 px icon column and centred in it, so the names line up. */}
                <svg
                  aria-hidden="true"
                  viewBox="8 2 104 116"
                  className="-m-[3px] size-[26px] shrink-0"
                  dangerouslySetInnerHTML={{ __html: FRIEND_SVG_INNER[friend.id] }}
                />
                <span className={titleClass}>{friend.title}</span>
                {summary.proactive === false && !collapsed && (
                  <span className="shrink-0 text-xs text-grey-500">
                    {summary.pausedReason === 'failures' ? 'gestört' : 'still'}
                  </span>
                )}
                {summary.unread && (
                  <span
                    className={cn(
                      'size-2 shrink-0 rounded-full bg-primary-600 dark:bg-primary-400',
                      collapsed && 'absolute top-1.5 right-3'
                    )}
                  >
                    <span className="sr-only">Neue Nachricht</span>
                  </span>
                )}
              </button>
            </NavTooltip>
            {!collapsed && (
              <button
                type="button"
                onClick={() => setActivityFor(friend.id)}
                aria-label={`Aktivität von ${friend.title}`}
                className="absolute inset-y-0 right-[15px] my-auto flex size-7 items-center justify-center rounded-md text-grey-500 opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/friend:opacity-100 [@media(hover:none)]:opacity-100"
              >
                <Activity className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </div>
        );
      })}
      {activityFriend && (
        <FriendActivityDialog
          friendId={activityFriend.id}
          summary={byId.get(activityFriend.id) ?? null}
          onClose={() => setActivityFor(null)}
          onOpenChat={() => {
            setActivityFor(null);
            chat.open(activityFriend.id);
          }}
        />
      )}
    </div>
  );
}
