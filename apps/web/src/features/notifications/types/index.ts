import { type NotificationDto } from '@gruenerator/contracts';
import { getRobotAvatarPath } from '@gruenerator/shared/avatar';
import {
  AtSign,
  CloudDownload,
  FileText,
  Flag,
  Globe,
  Heart,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Megaphone,
  TriangleAlert,
  MessageSquare,
  Newspaper,
  Share2,
  Rocket,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';

import { productText } from '../../../config/product';
import {
  navigateAction,
  openLinkAction,
  resumeFriendAction,
  setAvatarAction,
  type NotificationAction,
  type NotificationActionContext,
  type NotificationTypeConfig,
} from '../notificationConfig';

export type Notification = NotificationDto;

export type NotificationGroup =
  'attention' | 'documents' | 'board' | 'automations' | 'groups' | 'system';

export const NOTIFICATION_GROUPS: Record<NotificationGroup, { label: string; order: number }> = {
  // Steht oben: hier wartet etwas auf die Person (nach OpenMausBots Inbox-Reiter
  // „needs you“). Alles andere ist zur Info.
  attention: { label: 'Braucht dich', order: -1 },
  documents: { label: 'Dokumente', order: 0 },
  board: { label: 'Board', order: 1 },
  // Selbstlaufende Läufe lagen unter „Board", laufen aber auch ganz ohne Board:
  // wer Board-Lärm abstellte, verlor seine Hintergrund-Ergebnisse gleich mit.
  automations: { label: 'Automatisierungen', order: 2 },
  groups: { label: 'Projekte', order: 3 },
  system: { label: 'System', order: 4 },
};

/**
 * Das Ziel eines fertigen Laufs hängt an der ZUSTELLUNG, nicht am Typ. Bisher
 * stand „Dokument öffnen" auch über einem Chat-Ergebnis und über einer
 * Zusammenfassung, die gar kein Ziel hat. Board-Läufe tragen keine `delivery`
 * und bekommen das neutrale Label; fehlt die URL ganz (Zustellung
 * „Zusammenfassung"), führt der Knopf zur Aufgabe, statt zu verschwinden.
 */
function agentResultAction(ctx: NotificationActionContext): NotificationAction | null {
  const delivery = ctx.notification.metadata.delivery;
  if (ctx.notification.action_url) {
    const label =
      delivery === 'thread'
        ? 'Chat öffnen'
        : delivery === 'document'
          ? 'Dokument öffnen'
          : 'Öffnen';
    return openLinkAction(label)(ctx);
  }
  const taskId = ctx.notification.metadata.taskId;
  return typeof taskId === 'string'
    ? navigateAction(`/wiederkehrend?task=${taskId}`, 'Aufgabe öffnen')(ctx)
    : null;
}

export const NOTIFICATION_TYPES: Record<string, NotificationTypeConfig> = {
  document_shared: {
    label: 'Dokumente',
    description: 'Geteilte Dokumente, Berechtigungs- und Zugriffsänderungen',
    icon: FileText,
    group: 'documents',
    subtypes: ['document_shared', 'document_permission_changed', 'document_access_revoked'],
    actions: (ctx) => [openLinkAction('Dokument öffnen')(ctx)],
  },

  board_updates: {
    label: 'Board-Aufgaben',
    description: 'Wenn es Updates zu deinen Aufgaben gibt',
    icon: LayoutDashboard,
    group: 'board',
    actions: (ctx) => [openLinkAction('Board öffnen')(ctx)],
  },
  board_comment_added: {
    label: 'Kommentare & Erwähnungen',
    description: 'Neue Kommentare, Antworten und @-Erwähnungen',
    icon: MessageSquare,
    group: 'board',
    subtypes: ['board_comment_added', 'board_comment_reply', 'board_user_mentioned'],
    actions: (ctx) => [openLinkAction('Kommentar öffnen')(ctx)],
  },
  board_card_assigned: {
    label: 'Zugewiesene Aufgaben',
    description:
      'Wenn dir eine Aufgabe zugewiesen wird oder sich Karten ändern, die du beobachtest',
    icon: UserCheck,
    group: 'board',
    subtypes: [
      'board_card_assigned',
      'board_card_status_changed',
      'board_attachment_added',
      'board_due_date_reminder',
      'board_card_watching',
    ],
    actions: (ctx) => [openLinkAction('Aufgabe öffnen')(ctx)],
  },
  // Drei eigene Einträge statt eines Schlüssels mit `subtypes`: `actions` gilt
  // pro Schlüssel, unter einem gemeinsamen Dach trügen Erfolg, Fehlschlag und
  // Freigabe zwangsläufig dasselbe Label.
  agent_task_completed: {
    label: 'Lauf erledigt',
    description: 'Wenn eine wiederkehrende Aufgabe oder ein Board-Zeitplan fertig ist',
    icon: Sparkles,
    group: 'automations',
    actions: (ctx) => [agentResultAction(ctx)],
  },
  agent_task_failed: {
    label: 'Lauf fehlgeschlagen',
    description: 'Wenn ein geplanter Lauf nicht ausgeführt werden konnte',
    icon: Sparkles,
    group: 'automations',
    actions: (ctx) => [openLinkAction('Aufgabe prüfen')(ctx)],
  },
  agent_task_awaiting_review: {
    label: 'Lauf wartet auf Freigabe',
    description: 'Wenn ein geplanter Lauf auf deine Freigabe wartet',
    icon: Sparkles,
    group: 'automations',
    actions: (ctx) => [openLinkAction('Freigeben')(ctx)],
  },

  group_member_joined: {
    label: 'Mitglieder & Rollen',
    description: 'Wenn Mitglieder beitreten, austreten oder Rollen sich ändern',
    icon: Users,
    group: 'groups',
    subtypes: ['group_member_joined', 'group_member_left', 'group_role_changed'],
    actions: (ctx) => [openLinkAction('Projekt öffnen')(ctx)],
  },
  group_content_shared: {
    label: 'Geteilte Inhalte',
    description: 'Wenn Inhalte in deinem Projekt geteilt werden',
    icon: Share2,
    group: 'groups',
    actions: (ctx) => [openLinkAction('Beitrag öffnen')(ctx)],
  },
  group_comment_added: {
    label: 'Kommentare in Projekten',
    description:
      'Wenn jemand deinen geteilten Inhalt oder einen Beitrag kommentiert, den du kommentiert hast',
    icon: MessageSquare,
    group: 'groups',
    actions: (ctx) => [openLinkAction('Beitrag öffnen')(ctx)],
  },
  group_post_created: {
    label: 'Neue Beiträge',
    description: 'Wenn jemand in einem deiner Projekte einen Beitrag schreibt',
    icon: Newspaper,
    group: 'groups',
    actions: (ctx) => [openLinkAction('Beitrag öffnen')(ctx)],
  },
  group_chat_message: {
    label: 'Team-Chats',
    description: 'Wenn jemand in einem Team-Chat schreibt, an dem du beteiligt bist',
    icon: MessageSquare,
    group: 'groups',
    actions: (ctx) => [openLinkAction('Chat öffnen')(ctx)],
  },
  group_user_mentioned: {
    label: 'Erwähnungen',
    description: 'Wenn dich jemand in einem Projekt mit @Name erwähnt',
    icon: AtSign,
    group: 'groups',
    actions: (ctx) => [openLinkAction('Beitrag öffnen')(ctx)],
  },
  group_mention_all: {
    label: '@alle',
    description: 'Wenn jemand in einem deiner Projekte alle mit @alle anspricht',
    icon: Megaphone,
    group: 'groups',
    actions: (ctx) => [openLinkAction('Beitrag öffnen')(ctx)],
  },
  group_deleted: {
    label: 'Projekt aufgelöst',
    description: 'Wenn ein Projekt aufgelöst wird',
    icon: Users,
    group: 'groups',
  },
  group_join_requested: {
    label: 'Beitrittsanfragen',
    description:
      'Wenn jemand einem öffentlichen Projekt beitreten möchte oder deine Anfrage beantwortet wird',
    icon: UserPlus,
    group: 'groups',
    subtypes: ['group_join_requested', 'group_join_approved', 'group_join_denied'],
    actions: (ctx) => [openLinkAction('Projekt öffnen')(ctx)],
  },
  group_content_reported: {
    label: 'Gemeldete Inhalte',
    description: 'Wenn jemand einen Inhalt in einem Projekt meldet, das du verwaltest',
    icon: Flag,
    group: 'groups',
    actions: (ctx) => [openLinkAction('Projekt öffnen')(ctx)],
  },

  notebook_liked: {
    label: 'Notebook-Likes',
    description: 'Wenn andere dein öffentliches Notebook mögen',
    icon: Heart,
    group: 'system',
    actions: (ctx) => [openLinkAction('Notebook öffnen')(ctx)],
  },
  template_liked: {
    label: 'Vorlagen-Likes',
    description: 'Wenn andere deine veröffentlichte Vorlage mögen',
    icon: Heart,
    group: 'system',
    actions: (ctx) => [openLinkAction('Vorlage öffnen')(ctx)],
  },
  template_approved: {
    label: 'Vorlagen-Freigabe',
    description: 'Wenn deine eingereichte Vorlage freigegeben oder abgelehnt wird',
    icon: FileText,
    group: 'system',
    subtypes: ['template_approved', 'template_rejected'],
    actions: (ctx) => [openLinkAction('Vorlage öffnen')(ctx)],
  },
  wolke_new_files: {
    label: productText('Neue Wolke-Dateien'),
    description: productText(
      'Wenn in den Wolke-Ordnern deiner Notebooks neue Dateien gefunden werden'
    ),
    icon: CloudDownload,
    group: 'system',
    actions: (ctx) => [openLinkAction('Notebook öffnen')(ctx)],
  },
  support_reply: {
    label: 'Support',
    description: 'Antworten vom Support und, für Admins, neue Nachrichten an den Support',
    icon: LifeBuoy,
    group: 'system',
    subtypes: ['support_reply', 'support_message'],
    actions: (ctx) => [openLinkAction('Chat öffnen')(ctx)],
  },
  site_domain_renewal: {
    label: 'Domain verlängern',
    description: 'Wenn eine gekaufte Domain deiner Website verlängert werden muss',
    icon: Globe,
    group: 'attention',
    actions: (ctx) => [openLinkAction('Website öffnen')(ctx)],
  },
  daily_briefing: {
    label: 'Tagesbriefing',
    description: 'Deine Übersicht beim ersten Besuch des Tages',
    icon: Sun,
    group: 'system',
    actions: (ctx) => [openLinkAction('Briefing öffnen')(ctx)],
  },
  // Zur Info: der Friend hat geschrieben.
  friend_message: {
    label: 'Friends',
    description: 'Wenn dir ein Friend von sich aus schreibt',
    icon: Megaphone,
    group: 'system',
    actions: (ctx) => [openLinkAction('Chat öffnen')(ctx)],
  },
  // Braucht dich: der Friend hat sich nach Fehlschlägen abgeschaltet.
  friend_attention: {
    label: 'Friends: braucht dich',
    description: 'Wenn ein Friend nach Fehlern pausiert und du ihn wieder einschalten musst',
    icon: TriangleAlert,
    group: 'attention',
    actions: (ctx) => [resumeFriendAction(ctx), openLinkAction('Chat öffnen')(ctx)],
  },
  // Braucht dich: ein Chatbot hat sein Tageslimit erreicht oder hilft vielen nicht.
  chatbot_attention: {
    label: 'Chatbot braucht dich',
    description:
      'Wenn ein Chatbot sein Tageslimit erreicht oder viele Antworten nicht geholfen haben',
    icon: TriangleAlert,
    group: 'attention',
    actions: (ctx) => [openLinkAction('Chatbot öffnen')(ctx)],
  },
  early_access_granted: {
    label: 'Vorabzugang',
    description: 'Wenn eine Funktion, die du bei Next angefragt hast, für dich freigeschaltet ist',
    icon: Rocket,
    group: 'system',
    actions: (ctx) => [openLinkAction('Jetzt ausprobieren')(ctx)],
  },
  mail_inbox_message: {
    label: 'Neue Mail im Mail-Eingang',
    description: 'Wenn eine weitergeleitete Mail in deinem Mail-Eingang ankommt',
    icon: Mail,
    group: 'system',
    actions: (ctx) => [openLinkAction('Mail öffnen')(ctx)],
  },
  new_avatars: {
    label: 'Neue Avatare',
    description: 'Wenn neue Profil-Avatare verfügbar sind',
    icon: Sparkles,
    image: getRobotAvatarPath(11),
    group: 'system',
    actions: (ctx) => [setAvatarAction(11, 'Avatar aktivieren')(ctx)],
  },

  // transfer_downloaded: {
  //   label: 'Transfer-Download',
  //   description: 'Wenn jemand deine geteilte Datei herunterlädt',
  //   icon: Download,
  //   group: 'system',
  // },
};
