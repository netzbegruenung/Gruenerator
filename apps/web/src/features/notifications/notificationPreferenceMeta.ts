/**
 * Per-RAW-type metadata for the notification preferences UI.
 *
 * Unlike NOTIFICATION_TYPES (notificationConfig.ts), which merges several raw
 * types into a single bell/toggle, this map lists every raw notification type
 * individually (currently 30 — the count is enforced by the Record type, not by
 * this comment). The expert ("Erweiterte Einstellungen")
 * table needs per-raw-type rows because the importance tiers split merged
 * subtypes (e.g. board_user_mentioned is critical, board_comment_added is not),
 * so a merged toggle would misrepresent the per-channel state.
 *
 * The importance tiering itself is the backend's single source of truth
 * (apps/api/services/notifications/notificationPreferences.ts). This file is
 * display-only.
 */
import {
  AtSign,
  CalendarCheck,
  CloudDownload,
  FileText,
  Flag,
  Globe,
  Heart,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Megaphone,
  Mic,
  TriangleAlert,
  MessageSquare,
  Newspaper,
  Share2,
  Rocket,
  Sparkles,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';

import { productText } from '../../config/product';

import { NOTIFICATION_GROUPS, type NotificationGroup } from './types';

import type { NotificationType } from '@gruenerator/contracts';
import type { ComponentType } from 'react';

import { HAS_CALENDAR, IS_GRUENERATOR, servesPath } from '@/config/product';

export interface RawTypeMeta {
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  group: NotificationGroup;
}

export const RAW_TYPE_META: Record<NotificationType, RawTypeMeta> = {
  // Dokumente
  document_shared: {
    label: 'Dokument geteilt',
    description: 'Wenn ein Dokument mit dir geteilt wird',
    icon: FileText,
    group: 'documents',
  },
  document_permission_changed: {
    label: 'Berechtigung geändert',
    description: 'Wenn deine Berechtigung an einem Dokument geändert wird',
    icon: FileText,
    group: 'documents',
  },
  document_access_revoked: {
    label: 'Zugriff entzogen',
    description: 'Wenn dein Zugriff auf ein Dokument entzogen wird',
    icon: FileText,
    group: 'documents',
  },

  // Board
  board_updates: {
    label: 'Aufgaben-Updates',
    description: 'Updates zu deinen Board-Aufgaben',
    icon: LayoutDashboard,
    group: 'board',
  },
  board_comment_added: {
    label: 'Neue Kommentare',
    description: 'Neue Kommentare auf Karten und zu deinen Designs',
    icon: MessageSquare,
    group: 'board',
  },
  board_comment_reply: {
    label: 'Antworten',
    description: 'Antworten auf deine Kommentare',
    icon: MessageSquare,
    group: 'board',
  },
  board_user_mentioned: {
    label: 'Erwähnungen',
    description: 'Wenn du in einem Kommentar erwähnt wirst',
    icon: AtSign,
    group: 'board',
  },
  board_card_assigned: {
    label: 'Zuweisungen',
    description: 'Wenn dir eine Karte zugewiesen wird',
    icon: LayoutDashboard,
    group: 'board',
  },
  board_card_status_changed: {
    label: 'Statusänderungen',
    description: 'Wenn sich der Status einer beobachteten Karte ändert',
    icon: LayoutDashboard,
    group: 'board',
  },
  board_attachment_added: {
    label: 'Neue Anhänge',
    description: 'Wenn eine Datei an eine beobachtete Karte angehängt wird',
    icon: LayoutDashboard,
    group: 'board',
  },
  board_due_date_reminder: {
    label: 'Fälligkeits-Erinnerung',
    description: 'Erinnerung, wenn eine Karte demnächst fällig ist',
    icon: LayoutDashboard,
    group: 'board',
  },
  board_card_watching: {
    label: 'Beobachtete Karten',
    description: 'Aktivität auf Karten, die du beobachtest',
    icon: LayoutDashboard,
    group: 'board',
  },
  // Eigene Gruppe statt „Board": wer Board-Lärm abstellte, verlor sonst die
  // Ergebnisse seiner selbstlaufenden Aufgaben gleich mit — die laufen aber
  // auch ganz ohne Board.
  agent_task_completed: {
    label: 'Lauf erledigt',
    description: 'Wenn eine wiederkehrende Aufgabe oder ein Board-Zeitplan fertig ist',
    icon: Sparkles,
    group: 'automations',
  },
  agent_task_failed: {
    label: 'Lauf fehlgeschlagen',
    description: 'Wenn ein geplanter Lauf nicht ausgeführt werden konnte',
    icon: Sparkles,
    group: 'automations',
  },
  agent_task_awaiting_review: {
    label: 'Lauf wartet auf Freigabe',
    description: 'Wenn ein geplanter Lauf auf deine Freigabe wartet',
    icon: Sparkles,
    group: 'automations',
  },

  // Gruppen
  group_member_joined: {
    label: 'Mitglied tritt bei',
    description: 'Wenn ein Mitglied einem deiner Projekte beitritt',
    icon: Users,
    group: 'groups',
  },
  group_member_left: {
    label: 'Mitglied tritt aus',
    description: 'Wenn ein Mitglied eines deiner Projekte verlässt',
    icon: Users,
    group: 'groups',
  },
  group_role_changed: {
    label: 'Rollenänderung',
    description: 'Wenn sich eine Rolle in dem Projekt ändert',
    icon: Users,
    group: 'groups',
  },
  group_content_shared: {
    label: 'Geteilte Inhalte',
    description: 'Wenn Inhalte in einem deiner Projekte geteilt werden',
    icon: Share2,
    group: 'groups',
  },
  group_comment_added: {
    label: 'Kommentare in Projekten',
    description:
      'Wenn jemand deinen geteilten Inhalt oder einen Beitrag kommentiert, den du kommentiert hast',
    icon: MessageSquare,
    group: 'groups',
  },
  group_post_created: {
    label: 'Neue Beiträge',
    description: 'Wenn jemand in einem deiner Projekte einen Beitrag schreibt',
    icon: Newspaper,
    group: 'groups',
  },
  group_chat_message: {
    label: 'Team-Chats',
    description: 'Wenn jemand in einem Team-Chat schreibt, an dem du beteiligt bist',
    icon: MessageSquare,
    group: 'groups',
  },
  group_user_mentioned: {
    label: 'Erwähnungen',
    description: 'Wenn dich jemand in einem Projekt mit @Name erwähnt',
    icon: AtSign,
    group: 'groups',
  },
  group_mention_all: {
    label: '@alle',
    description: 'Wenn jemand in einem deiner Projekte alle mit @alle anspricht',
    icon: Megaphone,
    group: 'groups',
  },
  group_deleted: {
    label: 'Projekt aufgelöst',
    description: 'Wenn eines deiner Projekte aufgelöst wird',
    icon: Users,
    group: 'groups',
  },
  group_join_requested: {
    label: 'Beitrittsanfragen',
    description: 'Wenn jemand deinem öffentlichen Projekt beitreten möchte',
    icon: UserPlus,
    group: 'groups',
  },
  group_join_approved: {
    label: 'Beitritt angenommen',
    description: 'Wenn deine Beitrittsanfrage angenommen wird',
    icon: UserPlus,
    group: 'groups',
  },
  group_join_denied: {
    label: 'Beitritt abgelehnt',
    description: 'Wenn deine Beitrittsanfrage abgelehnt wird',
    icon: UserPlus,
    group: 'groups',
  },
  group_content_reported: {
    label: 'Gemeldete Inhalte',
    description: 'Wenn jemand einen Inhalt in einem Projekt meldet, das du verwaltest',
    icon: Flag,
    group: 'groups',
  },

  // System
  transfer_downloaded: {
    label: 'Transfer-Download',
    description: 'Wenn jemand deine geteilte Datei herunterlädt',
    icon: CloudDownload,
    group: 'system',
  },
  notebook_liked: {
    label: 'Notebook-Likes',
    description: 'Wenn jemand dein öffentliches Notebook mag',
    icon: Heart,
    group: 'system',
  },
  template_liked: {
    label: 'Vorlagen-Likes',
    description: 'Wenn jemand deine veröffentlichte Vorlage mag',
    icon: Heart,
    group: 'system',
  },
  template_approved: {
    label: 'Vorlage freigegeben',
    description: 'Wenn deine eingereichte Vorlage freigegeben wird',
    icon: FileText,
    group: 'system',
  },
  template_rejected: {
    label: 'Vorlage abgelehnt',
    description: 'Wenn deine eingereichte Vorlage abgelehnt wird',
    icon: FileText,
    group: 'system',
  },
  wolke_new_files: {
    label: productText('Neue Wolke-Dateien'),
    description: productText('Neue Dateien in den Wolke-Ordnern deiner Notebooks'),
    icon: CloudDownload,
    group: 'system',
  },
  daily_briefing: {
    label: 'Tagesbriefing',
    description: 'Wenn Groala dir dein Briefing für den Tag schreibt',
    icon: Sun,
    group: 'system',
  },
  friend_message: {
    label: 'Friends',
    description: 'Wenn dir ein Friend von sich aus schreibt',
    icon: Megaphone,
    group: 'system',
  },
  friend_attention: {
    label: 'Friends: braucht dich',
    description: 'Wenn ein Friend nach Fehlern pausiert und du ihn wieder einschalten musst',
    icon: TriangleAlert,
    group: 'attention',
  },
  chatbot_attention: {
    label: 'Chatbot braucht dich',
    description:
      'Wenn ein Chatbot sein Tageslimit erreicht oder viele Antworten nicht geholfen haben',
    icon: TriangleAlert,
    group: 'attention',
  },
  video_ai_ready: {
    label: 'KI-Schnitt fertig',
    description: 'Wenn dein KI-Schnitt zur Vorschau bereitsteht',
    icon: Sparkles,
    group: 'system',
  },
  video_ai_failed: {
    label: 'KI-Schnitt fehlgeschlagen',
    description: 'Wenn ein KI-Schnitt nicht erstellt werden konnte',
    icon: Sparkles,
    group: 'system',
  },
  meeting_ready: {
    label: 'Meeting ausgewertet',
    description: 'Wenn die Auswertung deines Meetings fertig ist',
    icon: Mic,
    group: 'system',
  },
  meeting_failed: {
    label: 'Meeting-Auswertung fehlgeschlagen',
    description: 'Wenn ein Meeting nicht ausgewertet werden konnte',
    icon: Mic,
    group: 'system',
  },
  schedule_poll_answer: {
    label: 'Antwort auf Terminumfrage',
    description: 'Wenn jemand auf deine Terminumfrage antwortet',
    icon: CalendarCheck,
    group: 'system',
  },
  schedule_poll_decided: {
    label: 'Termin festgelegt',
    description: 'Wenn bei einer Terminumfrage, auf die du geantwortet hast, der Termin steht',
    icon: CalendarCheck,
    group: 'system',
  },
  calendar_event_reminder: {
    label: 'Erinnerung an Termine',
    description: 'Wenn ein Termin ansteht, an den du erinnert werden möchtest',
    icon: CalendarCheck,
    group: 'system',
  },
  calendar_event_created: {
    label: 'Neue Projekttermine',
    description: 'Wenn jemand in einem deiner Projekte einen Termin anlegt',
    icon: CalendarCheck,
    group: 'groups',
  },
  calendar_event_changed: {
    label: 'Projekttermin geändert',
    description: 'Wenn ein Termin in einem deiner Projekte verschoben wird oder entfällt',
    icon: CalendarCheck,
    group: 'groups',
  },
  support_message: {
    label: 'Support (Admin)',
    description: 'Wenn jemand dem Support schreibt',
    icon: LifeBuoy,
    group: 'system',
  },
  support_reply: {
    label: 'Antworten vom Support',
    description: 'Wenn der Support auf dein Anliegen antwortet',
    icon: LifeBuoy,
    group: 'system',
  },
  site_domain_renewal: {
    label: 'Domain verlängern',
    description: 'Wenn eine gekaufte Domain deiner Website verlängert werden muss',
    icon: Globe,
    group: 'attention',
  },
  early_access_granted: {
    label: 'Vorabzugang',
    description: 'Wenn eine Funktion, die du bei Next angefragt hast, für dich freigeschaltet ist',
    icon: Rocket,
    group: 'system',
  },
  mail_inbox_message: {
    label: 'Neue Mail im Mail-Eingang',
    description: 'Wenn eine weitergeleitete Mail in deinem Mail-Eingang ankommt',
    icon: Mail,
    group: 'system',
  },
  new_avatars: {
    label: 'Neue Avatare',
    description: 'Wenn neue Profil-Avatare verfügbar sind',
    icon: Sparkles,
    group: 'system',
  },
};

/**
 * Raw types excluded from the expert preferences table. One-off announcement
 * types (e.g. new_avatars) have no meaningful per-user toggle — they fire once
 * and toggling them afterwards does nothing — so we keep them out of the UI.
 */
const HIDDEN_FROM_PREFS: ReadonlySet<NotificationType> = new Set<NotificationType>([
  'new_avatars',
  'daily_briefing',
  'friend_message',
  'friend_attention',
]);

// Set here, not in the table: the settings docs generator reads its strings as literals.
if (!servesPath('/studio')) {
  RAW_TYPE_META.board_comment_added.description = 'Neue Kommentare auf Karten';
}

const OTHER_PRODUCT_GROUPS: ReadonlySet<NotificationGroup> = new Set<NotificationGroup>([
  'documents',
  'groups',
  'board',
]);

/** From the group of system messages, whose rest are Grünerator features. */
const OTHER_PRODUCT_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>([
  'support_reply',
  'wolke_new_files',
  'schedule_poll_answer',
  'schedule_poll_decided',
]);

/** Raw types grouped by category, in group order, for the expert table. */
export function getRawTypesByGroup(): {
  group: NotificationGroup;
  label: string;
  types: NotificationType[];
}[] {
  const byGroup = new Map<NotificationGroup, NotificationType[]>();
  for (const [type, meta] of Object.entries(RAW_TYPE_META) as [NotificationType, RawTypeMeta][]) {
    if (HIDDEN_FROM_PREFS.has(type)) continue;
    if (!HAS_CALENDAR && type.startsWith('calendar_event_')) continue;
    // Automations and the other system messages are Grünerator features.
    if (
      !IS_GRUENERATOR &&
      !OTHER_PRODUCT_GROUPS.has(meta.group) &&
      !OTHER_PRODUCT_TYPES.has(type)
    ) {
      continue;
    }
    const existing = byGroup.get(meta.group) ?? [];
    existing.push(type);
    byGroup.set(meta.group, existing);
  }
  return (Object.keys(NOTIFICATION_GROUPS) as NotificationGroup[])
    .sort((a, b) => NOTIFICATION_GROUPS[a].order - NOTIFICATION_GROUPS[b].order)
    .map((group) => ({
      group,
      label: NOTIFICATION_GROUPS[group].label,
      types: byGroup.get(group) ?? [],
    }))
    .filter((g) => g.types.length > 0);
}
