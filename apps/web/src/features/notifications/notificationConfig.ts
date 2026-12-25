import { friendIdSchema } from '@gruenerator/contracts';
import { Bell, ExternalLink, Power, SmilePlus } from 'lucide-react';
import { toast } from 'sonner';

import { NOTIFICATION_TYPES } from './types';

import type { NotificationGroup } from './types';
import type { ComponentType } from 'react';

// ── Types ────────────────────────────────────────────────────────────

export const MAX_BODY_LENGTH = 120;
export const MAX_ACTIONS = 2;
export const MAX_ACTION_LABEL_LENGTH = 20;

export interface NotificationAction {
  label: string;
  icon: ComponentType<{ className?: string }>;
  run: (ctx: NotificationActionContext) => void;
}

export interface NotificationActionContext {
  notification: { id: string; action_url: string | null; metadata: Record<string, unknown> };
  navigate: (path: string) => void;
  markAsRead: (id: string) => void;
  refreshProfile: () => void;
  refreshFriends: () => void;
}

export interface NotificationTypeConfig {
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  image?: string;
  group?: NotificationGroup;
  actions?: (ctx: NotificationActionContext) => (NotificationAction | null)[];
  // Backend notification types that this UI toggle controls. When omitted,
  // the toggle controls only its own key. Merged toggles list all the
  // raw types they cover so a single switch fans out the write.
  subtypes?: string[];
}

// ── Shared action builders ───────────────────────────────────────────
// Composable factories — each returns a function that takes ctx and produces an action (or null).
// Use in notification type configs: actions: (ctx) => [openLinkAction('Öffnen')(ctx), setAvatarAction(10)(ctx)]

export function openLinkAction(label = 'Öffnen') {
  return (ctx: NotificationActionContext): NotificationAction | null => {
    if (!ctx.notification.action_url) return null;
    return {
      label,
      icon: ExternalLink,
      run: (c) => {
        c.markAsRead(c.notification.id);
        c.navigate(c.notification.action_url!);
      },
    };
  };
}

export function setAvatarAction(avatarId: number, label = 'Avatar aktivieren') {
  return (_ctx: NotificationActionContext): NotificationAction => ({
    label,
    icon: SmilePlus,
    run: async (c) => {
      c.markAsRead(c.notification.id);
      const { profileApiService } = await import('../profile/services/profileApiService');
      await profileApiService.updateAvatar(avatarId);
      c.refreshProfile();
    },
  });
}

/** „Wieder einschalten“ für einen Friend, der sich nach Fehlschlägen pausiert hat. */
export function resumeFriendAction(ctx: NotificationActionContext): NotificationAction | null {
  const parsed = friendIdSchema.safeParse(ctx.notification.metadata.friendId);
  if (!parsed.success) return null;
  const friendId = parsed.data;
  return {
    label: 'Wieder einschalten',
    icon: Power,
    run: async (c) => {
      const { getContractsClient } = await import('@gruenerator/shared/api');
      const result = await getContractsClient()
        .friends.settings({ params: { friendId }, body: { proactive: true } })
        .catch(() => null);
      if (result?.status !== 200) {
        // Ungelesen lassen: die Meldung bleibt, bis der Friend wirklich läuft.
        toast.error('Konnte ihn nicht wieder einschalten. Versuch es in seiner Aktivität.');
        return;
      }
      c.markAsRead(c.notification.id);
      c.refreshFriends();
    },
  };
}

export function navigateAction(
  path: string,
  label: string,
  icon: ComponentType<{ className?: string }> = ExternalLink
) {
  return (_ctx: NotificationActionContext): NotificationAction => ({
    label,
    icon,
    run: (c) => {
      c.markAsRead(c.notification.id);
      c.navigate(path);
    },
  });
}

// ── Lookup helpers ───────────────────────────────────────────────────

const DEFAULT_CONFIG: NotificationTypeConfig = {
  label: 'Benachrichtigung',
  description: '',
  icon: Bell,
};

// Several raw notification types are merged under one config key via `subtypes`
// (e.g. board_user_mentioned → board_comment_added). Without resolving them, the
// direct key lookup below would miss the subtype and fall back to DEFAULT_CONFIG
// — meaning no icon, group, or action button. This reverse index maps each
// subtype back to its parent key so subtypes inherit the parent's config.
//
// Built on first use, not at module load: `./types` imports this module, so
// when `./types` is loaded first, NOTIFICATION_TYPES is still uninitialised
// while this file evaluates.
let subtypeToParent: Record<string, string> | null = null;

function resolveKey(type: string): string {
  if (NOTIFICATION_TYPES[type]) return type;
  subtypeToParent ??= Object.entries(NOTIFICATION_TYPES).reduce<Record<string, string>>(
    (acc, [key, cfg]) => {
      cfg.subtypes?.forEach((sub) => {
        acc[sub] = key;
      });
      return acc;
    },
    {}
  );
  return subtypeToParent[type] ?? type;
}

export function getNotificationConfig(type: string): NotificationTypeConfig {
  return NOTIFICATION_TYPES[resolveKey(type)] ?? DEFAULT_CONFIG;
}

export function getNotificationActions(
  type: string,
  ctx: NotificationActionContext
): NotificationAction[] {
  const config = NOTIFICATION_TYPES[resolveKey(type)];
  return ((config?.actions?.(ctx) ?? []).filter(Boolean) as NotificationAction[]).slice(
    0,
    MAX_ACTIONS
  );
}

export function truncateBody(body: string | null | undefined): string | null {
  if (!body) return null;
  if (body.length <= MAX_BODY_LENGTH) return body;
  return body.slice(0, MAX_BODY_LENGTH - 1) + '…';
}
