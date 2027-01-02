/**
 * "Daten exportieren" in the Datenschutz settings (Art. 15/20 DSGVO): the
 * person's own text data as JSON and Markdown in one ZIP.
 *
 * Two halves: `collectExportData` reads (only own, not trashed rows, columns
 * named explicitly — never secrets such as tokens or API keys),
 * `buildExportZip` packs and is pure so the layout is testable without a
 * database. Media files and chat attachments are listed, not included: they can
 * run to gigabytes. Of an attachment the export carries the extracted text —
 * that is also where text pasted into the composer lives.
 */
import { slugifyName } from '@gruenerator/shared/utils';
import AdmZip from 'adm-zip';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';

import { CURRENT_PRODUCT } from '../../config/product.js';
import {
  calendarFeeds,
  calendarSubscriptions,
  chatMessages,
  chatThreadAttachments,
  chatThreads,
  documents,
  mailInboxAddresses,
  mailInboxAttachments,
  mailInboxMessages,
  mailInboxSenders,
  calendarEventReminders,
  calendarEvents,
  calendars,
  friendHints,
  friendPrefs,
  friendRuns,
  friendSharepics,
  meetingChatMessages,
  meetings,
  schedulePollAnswers,
  schedulePollOptions,
  schedulePolls,
  schedulePollVotes,
  profiles,
  reisekostenAbrechnungen,
  reisekostenProfile,
  sharedMedia,
  supportMessages,
  supportThreads,
  userAgents,
  userSocialInsights,
  userSocialPosts,
  userTemplates,
  userTextForms,
} from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { notTrashed } from '../../database/trash.js';
import { toIsoOrNull } from '../../utils/toIsoString.js';
import { decryptCredential } from '../../utils/validation/encryption.js';
import { ASSISTANT } from '../chat/assistantName.js';
import { mailInboxConfig } from '../mailInbox/config.js';
import { safeDownloadName } from '../mailInbox/mailFiles.js';
import { memoryService } from '../memory/index.js';
import { computeUserUsage } from '../usage/userUsageStats.js';

import { listSharedContent } from './shareInventory.js';

/**
 * Uncompressed text ceiling. The response is built in memory and synchronous;
 * above this the request says so instead of running into the proxy timeout.
 */
export const MAX_EXPORT_BYTES = 150 * 1024 * 1024;

export class DataExportTooLargeError extends Error {
  constructor() {
    super('data export exceeds MAX_EXPORT_BYTES');
    this.name = 'DataExportTooLargeError';
  }
}

export interface ExportChat {
  id: string;
  title: string | null;
  createdAt: string | null;
  messages: { role: string; content: string | null; createdAt: string | null }[];
  attachments: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string | null;
    text: string | null;
  }[];
}

export interface ExportDocument {
  id: string;
  title: string;
  filename: string | null;
  sourceUrl: string | null;
  createdAt: string | null;
  text: string | null;
}

export interface ExportData {
  exportedAt: string;
  profile: Record<string, unknown>;
  chats: ExportChat[];
  memories: unknown[];
  documents: ExportDocument[];
  agents: unknown[];
  recipes: unknown[];
  templates: unknown[];
  shares: unknown;
  usage: unknown;
  media: unknown[];
  /** Support threads; replies carry the team label, never an admin's identity. */
  support: {
    title: string;
    status: 'offen' | 'erledigt';
    messages: { from: 'du' | 'support'; text: string; createdAt: string | null }[];
  }[];
  /** Own meetings, and own questions also about meetings others shared. */
  meetings: { eigene: unknown[]; chats: unknown[] };
  /** Own Terminumfragen with their dates, and own answers in any of them. */
  terminumfragen: { eigene: unknown[]; antworten: unknown[] };
  /** Own appointments and calendars. */
  termine: { kalender: unknown[]; termine: unknown[]; erinnerungen: unknown[] };
  /** Mail-Eingang. Never the stored raw mail: it names all recipients. */
  mailEingang: { adresse: string | null; absender: unknown[]; mails: unknown[] };
  /** Fixed details from Einstellungen → Reisekosten and the saved claims. */
  reisekosten: { angaben: unknown; abrechnungen: unknown[] };
  /** Added calendars (imported files included, addresses are secrets) and own links, without the secret. */
  kalender: { abos: unknown[]; links: unknown[] };
  /** Groala and Soli: settings, runs with reactions, hints, drafts and own imported posts. Their chats are in `chats`. */
  friends: {
    einstellungen: unknown[];
    laeufe: unknown[];
    hinweise: unknown[];
    sharepics: unknown[];
    eigenePosts: unknown[];
    kennzahlen: unknown[];
  };
}

/** One file that cannot be decrypted must not cost the person their export. */
export function importedFile(encrypted: string): { datei: string | null; hinweis?: string } {
  try {
    return { datei: decryptCredential(encrypted) };
  } catch {
    return { datei: null, hinweis: 'Die Datei konnte nicht entschlüsselt werden.' };
  }
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** An export of someone who never used the Mail-Eingang does not name it. */
const hasMailInbox = ({ mailEingang: m }: ExportData): boolean =>
  m.adresse !== null || m.absender.length > 0 || m.mails.length > 0;

function readme(data: ExportData): string {
  return [
    `Deine Daten aus ${ASSISTANT.dative}`,
    `Exportiert am ${data.exportedAt}`,
    '',
    'Inhalt:',
    '  profil.json             Dein Profil und deine Einstellungen',
    `  chats/                  Deine Chats mit allen Nachrichten und dem Text deiner Anhänge (${data.chats.length})`,
    `  erinnerungen.json       Was sich ${ASSISTANT.nominative} über dich merkt (${data.memories.length})`,
    `  dokumente/              Deine hochgeladenen Dokumente als Text (${data.documents.length})`,
    `  agents.json             Deine Agents (${data.agents.length})`,
    `  rezepte.json            Deine Rezepte (${data.recipes.length})`,
    `  vorlagen.json           Deine Vorlagen (${data.templates.length})`,
    '  geteilte-inhalte.json   Was du gerade per Link oder öffentlich teilst',
    '  nutzung.json            Deine Nutzung der KI-Modelle',
    `  medien-liste.json       Deine Mediathek als Liste (${data.media.length})`,
    `  support.json            Deine Anliegen beim ${CURRENT_PRODUCT.name}-Support (${data.support.length})`,
    `  meetings.json           Deine Meetings mit Transkript und deine Fragen dazu (${data.meetings.eigene.length})`,
    `  termine.json            Deine eigenen Termine und Kalender (${data.termine.termine.length})`,
    `  terminumfragen.json     Deine Terminumfragen und deine Antworten (${data.terminumfragen.eigene.length})`,
    `  reisekosten.json        Deine Reisekosten-Angaben und Abrechnungen (${data.reisekosten.abrechnungen.length})`,
    `  kalender.json           Deine hinzugefügten Kalender, ohne die geheimen Adressen (${data.kalender.abos.length})`,
    ...(hasMailInbox(data)
      ? [
          `  mail-eingang.json       Deine Mail-Adresse, Absender und Mails, Anhänge nur mit Name und Größe (${data.mailEingang.mails.length})`,
        ]
      : []),
    `  friends.json            Groala und Soli: Einstellungen, Läufe, deine Reaktionen und eigene Posts (${data.friends.laeufe.length})`,
    '',
    'Nicht enthalten:',
    '  Bilder, Videos, Audios und Dateien selbst. Du kannst sie einzeln in der',
    '  Mediathek herunterladen. medien-liste.json zeigt, was dort liegt.',
    '  Dateien aus Chats stehen mit Name, Typ und Größe beim jeweiligen Chat.',
    '  Inhalte im Papierkorb und Inhalte anderer Personen, auch aus Projekten.',
    '',
  ].join('\n');
}

/** Pure: lays the collected data out as files and zips them. */
export function buildExportZip(data: ExportData): Buffer {
  const files: [string, string][] = [
    ['README.txt', readme(data)],
    ['profil.json', json(data.profile)],
    ['erinnerungen.json', json(data.memories)],
    ['agents.json', json(data.agents)],
    ['rezepte.json', json(data.recipes)],
    ['vorlagen.json', json(data.templates)],
    ['geteilte-inhalte.json', json(data.shares)],
    ['nutzung.json', json(data.usage)],
    ['medien-liste.json', json(data.media)],
    ['support.json', json(data.support)],
    ['meetings.json', json(data.meetings)],
    ['terminumfragen.json', json(data.terminumfragen)],
    ['termine.json', json(data.termine)],
    ['reisekosten.json', json(data.reisekosten)],
    ['kalender.json', json(data.kalender)],
    ['friends.json', json(data.friends)],
  ];
  if (hasMailInbox(data)) files.push(['mail-eingang.json', json(data.mailEingang)]);
  for (const chat of data.chats) {
    files.push([
      `chats/${slugifyName(chat.title ?? '', 'chat')}-${chat.id.slice(0, 8)}.json`,
      json(chat),
    ]);
  }
  files.push([
    'dokumente/index.json',
    json(data.documents.map(({ text: _text, ...meta }) => meta)),
  ]);
  for (const doc of data.documents) {
    if (doc.text) {
      files.push([
        `dokumente/${slugifyName(doc.title, 'dokument')}-${doc.id.slice(0, 8)}.md`,
        `# ${doc.title}\n\n${doc.text}\n`,
      ]);
    }
  }

  let total = 0;
  const zip = new AdmZip();
  for (const [name, content] of files) {
    const bytes = Buffer.from(content, 'utf8');
    total += bytes.length;
    if (total > MAX_EXPORT_BYTES) throw new DataExportTooLargeError();
    zip.addFile(name, bytes);
  }
  return zip.toBuffer();
}

export async function collectExportData(userId: string): Promise<ExportData> {
  const db = getDrizzleInstance();

  const [profileRow] = await db
    .select({
      display_name: profiles.display_name,
      first_name: profiles.first_name,
      last_name: profiles.last_name,
      username: profiles.username,
      email: profiles.email,
      locale: profiles.locale,
      landesverband_id: profiles.landesverband_id,
      created_at: profiles.created_at,
      last_login: profiles.last_login,
      custom_prompt: profiles.custom_prompt,
      presseabbinder: profiles.presseabbinder,
      custom_antrag_gliederung: profiles.custom_antrag_gliederung,
      default_startpage: profiles.default_startpage,
      memory_enabled: profiles.memory_enabled,
      proactive_briefing_enabled: profiles.proactive_briefing_enabled,
      ai_consent_at: profiles.ai_consent_at,
      reduce_motion: profiles.reduce_motion,
      reduce_transparency: profiles.reduce_transparency,
      show_page_elements: profiles.show_page_elements,
    })
    .from(profiles)
    .where(eq(profiles.id, userId));

  const threads = await db
    .select({ id: chatThreads.id, title: chatThreads.title, created_at: chatThreads.created_at })
    .from(chatThreads)
    .where(and(eq(chatThreads.user_id, userId), notTrashed(chatThreads)))
    .orderBy(desc(chatThreads.created_at));

  const threadIds = threads.map((t) => t.id);
  // In a team chat other members write into the owner's thread; their
  // messages are their data, not the owner's. Assistant replies carry the
  // user_id of whoever asked, so the same rule applies to both roles.
  const messages = threadIds.length
    ? await db
        .select({
          thread_id: chatMessages.thread_id,
          role: chatMessages.role,
          content: chatMessages.content,
          created_at: chatMessages.created_at,
        })
        .from(chatMessages)
        .where(
          and(
            inArray(chatMessages.thread_id, threadIds),
            inArray(chatMessages.role, ['user', 'assistant']),
            or(eq(chatMessages.user_id, userId), isNull(chatMessages.user_id))
          )
        )
        .orderBy(asc(chatMessages.created_at))
    : [];

  const byThread = new Map<string, ExportChat['messages']>();
  for (const m of messages) {
    if (!m.thread_id) continue;
    const list = byThread.get(m.thread_id) ?? [];
    list.push({ role: m.role, content: m.content, createdAt: toIsoOrNull(m.created_at) });
    byThread.set(m.thread_id, list);
  }

  const attachments = threadIds.length
    ? await db
        .select({
          thread_id: chatThreadAttachments.thread_id,
          name: chatThreadAttachments.name,
          mime_type: chatThreadAttachments.mime_type,
          size_bytes: chatThreadAttachments.size_bytes,
          extracted_text: chatThreadAttachments.extracted_text,
          created_at: chatThreadAttachments.created_at,
        })
        .from(chatThreadAttachments)
        .where(
          and(
            inArray(chatThreadAttachments.thread_id, threadIds),
            // Nullable in Postgres (schema.sql), even though the Drizzle column says notNull.
            or(eq(chatThreadAttachments.user_id, userId), isNull(chatThreadAttachments.user_id))
          )
        )
        .orderBy(asc(chatThreadAttachments.created_at))
    : [];

  const attachmentsByThread = new Map<string, ExportChat['attachments']>();
  for (const a of attachments) {
    if (!a.thread_id) continue;
    const list = attachmentsByThread.get(a.thread_id) ?? [];
    list.push({
      name: a.name,
      mimeType: a.mime_type,
      sizeBytes: a.size_bytes,
      createdAt: toIsoOrNull(a.created_at),
      text: a.extracted_text,
    });
    attachmentsByThread.set(a.thread_id, list);
  }

  const docs = await db
    .select({
      id: documents.id,
      title: documents.title,
      filename: documents.filename,
      source_url: documents.source_url,
      created_at: documents.created_at,
      markdown_content: documents.markdown_content,
      ocr_text: documents.ocr_text,
    })
    .from(documents)
    .where(and(eq(documents.user_id, userId), notTrashed(documents)))
    .orderBy(desc(documents.created_at));

  const agents = await db
    .select({
      identifier: userAgents.identifier,
      title: userAgents.title,
      description: userAgents.description,
      system_role: userAgents.system_role,
      opening_message: userAgents.opening_message,
      share_mode: userAgents.share_mode,
      created_at: userAgents.created_at,
      updated_at: userAgents.updated_at,
    })
    .from(userAgents)
    .where(and(eq(userAgents.user_id, userId), notTrashed(userAgents)));

  const recipes = await db
    .select({
      mention: userTextForms.mention,
      title: userTextForms.title,
      description: userTextForms.description,
      text_type: userTextForms.text_type,
      style_block: userTextForms.style_block,
      examples: userTextForms.examples,
      share_mode: userTextForms.share_mode,
      created_at: userTextForms.created_at,
      updated_at: userTextForms.updated_at,
    })
    .from(userTextForms)
    .where(and(eq(userTextForms.user_id, userId), notTrashed(userTextForms)));

  const templates = await db
    .select({
      title: userTemplates.title,
      description: userTemplates.description,
      template_type: userTemplates.template_type,
      external_url: userTemplates.external_url,
      is_private: userTemplates.is_private,
      created_at: userTemplates.created_at,
      updated_at: userTemplates.updated_at,
    })
    .from(userTemplates)
    .where(
      and(
        eq(userTemplates.user_id, userId),
        eq(userTemplates.is_example, false),
        notTrashed(userTemplates)
      )
    );

  const media = await db
    .select({
      title: sharedMedia.title,
      original_filename: sharedMedia.original_filename,
      media_type: sharedMedia.media_type,
      mime_type: sharedMedia.mime_type,
      file_size: sharedMedia.file_size,
      created_at: sharedMedia.created_at,
    })
    .from(sharedMedia)
    .where(and(eq(sharedMedia.user_id, userId), notTrashed(sharedMedia)))
    .orderBy(desc(sharedMedia.created_at));

  const supportRows = await db
    .select({
      threadId: supportThreads.id,
      title: supportThreads.title,
      status: supportThreads.status,
      role: supportMessages.sender_role,
      body: supportMessages.body,
      created_at: supportMessages.created_at,
    })
    .from(supportMessages)
    .innerJoin(supportThreads, eq(supportThreads.id, supportMessages.thread_id))
    .where(eq(supportThreads.user_id, userId))
    .orderBy(asc(supportThreads.created_at), asc(supportMessages.created_at));
  const support = new Map<string, ExportData['support'][number]>();
  for (const row of supportRows) {
    let thread = support.get(row.threadId);
    if (!thread) {
      thread = {
        title: row.title,
        status: row.status === 'resolved' ? 'erledigt' : 'offen',
        messages: [],
      };
      support.set(row.threadId, thread);
    }
    thread.messages.push({
      from: row.role === 'admin' ? 'support' : 'du',
      text: row.body,
      createdAt: toIsoOrNull(row.created_at),
    });
  }

  const [reisekostenAngaben] = await db
    .select({
      funktion: reisekostenProfile.funktion,
      wahlBeschlussVom: reisekostenProfile.wahl_beschluss_vom,
      strasse: reisekostenProfile.strasse,
      hausnr: reisekostenProfile.hausnr,
      plz: reisekostenProfile.plz,
      ort: reisekostenProfile.ort,
      telefon: reisekostenProfile.telefon,
    })
    .from(reisekostenProfile)
    .where(eq(reisekostenProfile.user_id, userId));
  const reisekostenRows = await db
    .select({
      titel: reisekostenAbrechnungen.titel,
      status: reisekostenAbrechnungen.status,
      state: reisekostenAbrechnungen.state,
      belege: reisekostenAbrechnungen.belege,
      created_at: reisekostenAbrechnungen.created_at,
      updated_at: reisekostenAbrechnungen.updated_at,
    })
    .from(reisekostenAbrechnungen)
    .where(and(eq(reisekostenAbrechnungen.user_id, userId), notTrashed(reisekostenAbrechnungen)))
    .orderBy(desc(reisekostenAbrechnungen.updated_at));

  const meetingRows = await db
    .select({
      id: meetings.id,
      titel: meetings.title,
      aufgenommen: meetings.started_at,
      dauerSekunden: meetings.duration_seconds,
      stimmen: meetings.voices,
      transkript: meetings.transcript,
      auswertung: meetings.analysis,
    })
    .from(meetings)
    .where(and(eq(meetings.user_id, userId), notTrashed(meetings)))
    .orderBy(desc(meetings.started_at));
  const meetingChats = await db
    .select({
      meetingId: meetingChatMessages.meeting_id,
      role: meetingChatMessages.role,
      text: meetingChatMessages.content,
      createdAt: meetingChatMessages.created_at,
    })
    .from(meetingChatMessages)
    .where(eq(meetingChatMessages.user_id, userId))
    .orderBy(asc(meetingChatMessages.id));

  const pollRows = await db
    .select({
      id: schedulePolls.id,
      titel: schedulePolls.title,
      notiz: schedulePolls.description,
      ort: schedulePolls.location,
      antwortenBis: schedulePolls.closes_on,
      angelegt: schedulePolls.created_at,
      // Written out: Drizzle would render a column here as a bare "id", which is the option's.
      termine: sql<unknown>`(SELECT jsonb_agg(jsonb_build_object(
          'tag', o.day, 'von', o.start_time, 'bis', o.end_time, 'festgelegt', o.chosen_at IS NOT NULL)
          ORDER BY o.day, o.start_time)
        FROM schedule_poll_options o WHERE o.poll_id = schedule_polls.id)`,
    })
    .from(schedulePolls)
    .where(and(eq(schedulePolls.user_id, userId), notTrashed(schedulePolls)))
    .orderBy(desc(schedulePolls.created_at));
  const pollAnswers = await db
    .select({
      umfrage: schedulePolls.title,
      tag: schedulePollOptions.day,
      von: schedulePollOptions.start_time,
      bis: schedulePollOptions.end_time,
      antwort: schedulePollVotes.vote,
    })
    .from(schedulePollAnswers)
    .innerJoin(
      schedulePolls,
      and(eq(schedulePolls.id, schedulePollAnswers.poll_id), notTrashed(schedulePolls))
    )
    .innerJoin(schedulePollVotes, eq(schedulePollVotes.answer_id, schedulePollAnswers.id))
    .innerJoin(schedulePollOptions, eq(schedulePollOptions.id, schedulePollVotes.option_id))
    .where(eq(schedulePollAnswers.user_id, userId))
    .orderBy(asc(schedulePollOptions.day), asc(schedulePollOptions.start_time));

  const ownCalendarRows = await db
    .select({ id: calendars.id, name: calendars.name, farbe: calendars.color })
    .from(calendars)
    .where(eq(calendars.user_id, userId))
    .orderBy(asc(calendars.created_at));
  const eventRows = await db
    .select({
      id: calendarEvents.id,
      titel: calendarEvents.title,
      ort: calendarEvents.location,
      notiz: calendarEvents.description,
      beginn: calendarEvents.starts_at,
      ende: calendarEvents.ends_at,
      ersterTag: calendarEvents.first_day,
      letzterTag: calendarEvents.last_day,
      kalenderId: calendarEvents.calendar_id,
      projektId: calendarEvents.group_id,
    })
    .from(calendarEvents)
    .where(and(eq(calendarEvents.user_id, userId), notTrashed(calendarEvents)))
    .orderBy(asc(calendarEvents.created_at));
  // Also on appointments of others in a project, so by id and without their title.
  const reminderRows = await db
    .select({ terminId: calendarEventReminders.event_id, vorlauf: calendarEventReminders.lead })
    .from(calendarEventReminders)
    .where(eq(calendarEventReminders.user_id, userId));

  const calendarRows = await db
    .select({
      name: calendarSubscriptions.name,
      art: calendarSubscriptions.kind,
      inhalt: calendarSubscriptions.content_encrypted,
      created_at: calendarSubscriptions.created_at,
    })
    .from(calendarSubscriptions)
    .where(eq(calendarSubscriptions.user_id, userId))
    .orderBy(asc(calendarSubscriptions.created_at));

  const feedRows = await db
    .select({
      projekt: calendarFeeds.group_id,
      arten: calendarFeeds.sources,
      created_at: calendarFeeds.created_at,
    })
    .from(calendarFeeds)
    .where(eq(calendarFeeds.user_id, userId));

  const [mailAddress] = await db
    .select({ local_part: mailInboxAddresses.local_part })
    .from(mailInboxAddresses)
    .where(and(eq(mailInboxAddresses.user_id, userId), isNull(mailInboxAddresses.retired_at)));
  const mailSenders = await db
    .select({
      email: mailInboxSenders.email,
      confirmed_at: mailInboxSenders.confirmed_at,
      created_at: mailInboxSenders.created_at,
    })
    .from(mailInboxSenders)
    .where(eq(mailInboxSenders.user_id, userId))
    .orderBy(asc(mailInboxSenders.created_at));
  const mailRows = await db
    .select({
      id: mailInboxMessages.id,
      status: mailInboxMessages.status,
      reject_reason: mailInboxMessages.reject_reason,
      from_address: mailInboxMessages.from_address,
      to_address: mailInboxMessages.to_address,
      subject: mailInboxMessages.subject,
      sent_at: mailInboxMessages.sent_at,
      received_at: mailInboxMessages.received_at,
      body_text: mailInboxMessages.body_text,
    })
    .from(mailInboxMessages)
    .where(and(eq(mailInboxMessages.user_id, userId), notTrashed(mailInboxMessages)))
    .orderBy(desc(mailInboxMessages.received_at));
  const mailAttachments = await db
    .select({
      message_id: mailInboxAttachments.message_id,
      name: mailInboxAttachments.name,
      size_bytes: mailInboxAttachments.size_bytes,
    })
    .from(mailInboxAttachments)
    .innerJoin(
      mailInboxMessages,
      and(eq(mailInboxMessages.id, mailInboxAttachments.message_id), notTrashed(mailInboxMessages))
    )
    .where(eq(mailInboxMessages.user_id, userId))
    .orderBy(asc(mailInboxAttachments.name));
  const byMail = new Map<string, { name: string; groesseBytes: number }[]>();
  for (const a of mailAttachments) {
    const list = byMail.get(a.message_id) ?? [];
    list.push({ name: safeDownloadName(a.name), groesseBytes: a.size_bytes });
    byMail.set(a.message_id, list);
  }
  const mailDomain = mailInboxConfig()?.domain;
  const friendPrefRows = await db
    .select({
      friend: friendPrefs.friend_id,
      meldetSich: friendPrefs.proactive,
      email: friendPrefs.email,
      push: friendPrefs.push,
      uhrzeit: friendPrefs.run_hour,
      wochentage: friendPrefs.weekdays,
      ton: friendPrefs.tone,
      liestBoards: friendPrefs.read_boards,
      liestKalender: friendPrefs.read_calendar,
      cloudOrdner: friendPrefs.cloud_folders,
      weitere: friendPrefs.own,
    })
    .from(friendPrefs)
    .where(eq(friendPrefs.user_id, userId));
  const friendRunRows = await db
    .select({
      friend: friendRuns.friend_id,
      tag: friendRuns.day,
      ergebnis: friendRuns.outcome,
      grund: friendRuns.reason,
      anlaesse: friendRuns.refs,
      gezeigt: friendRuns.seen,
      art: friendRuns.kind,
      thema: friendRuns.topic,
      landesverband: friendRuns.landesverband,
      bewertung: friendRuns.feedback,
      geoeffnet: friendRuns.opened_at,
      reaktionen: sql<string[] | null>`(SELECT jsonb_agg(s.kind ORDER BY s.created_at)
        FROM friend_signals s
        WHERE s.user_id = friend_runs.user_id
          AND s.friend_id = friend_runs.friend_id
          AND s.day = friend_runs.day)`,
    })
    .from(friendRuns)
    .where(eq(friendRuns.user_id, userId))
    .orderBy(desc(friendRuns.day));
  const friendHintRows = await db
    .select({
      friend: friendHints.friend_id,
      tag: friendHints.day,
      art: friendHints.kind,
      ergebnis: friendHints.outcome,
      grund: friendHints.reason,
      bewertung: friendHints.feedback,
      geoeffnet: friendHints.opened_at,
    })
    .from(friendHints)
    .where(eq(friendHints.user_id, userId))
    .orderBy(desc(friendHints.created_at));
  const friendSharepicRows = await db
    .select({
      friend: friendSharepics.friend_id,
      tag: friendSharepics.day,
      format: friendSharepics.format,
      text: friendSharepics.text,
    })
    .from(friendSharepics)
    .where(eq(friendSharepics.user_id, userId))
    .orderBy(desc(friendSharepics.created_at));
  const ownPostRows = await db
    .select({
      plattform: userSocialPosts.platform,
      art: userSocialPosts.kind,
      text: userSocialPosts.caption,
      veroeffentlicht: userSocialPosts.published_at,
    })
    .from(userSocialPosts)
    .where(eq(userSocialPosts.user_id, userId))
    .orderBy(desc(userSocialPosts.published_at));
  const ownInsightRows = await db
    .select({
      plattform: userSocialInsights.platform,
      datei: userSocialInsights.file,
      werte: userSocialInsights.entries,
    })
    .from(userSocialInsights)
    .where(eq(userSocialInsights.user_id, userId));

  const [memories, shares, usage] = await Promise.all([
    memoryService.list(userId),
    listSharedContent(userId),
    computeUserUsage(userId, { from: '2000-01-01' }),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    profile: profileRow ?? {},
    chats: threads.map((t) => ({
      id: t.id,
      title: t.title,
      createdAt: toIsoOrNull(t.created_at),
      messages: byThread.get(t.id) ?? [],
      attachments: attachmentsByThread.get(t.id) ?? [],
    })),
    memories: memories.map((m) => ({
      kind: m.kind,
      text: m.text,
      source: m.source,
      createdAt: toIsoOrNull(m.created_at),
    })),
    documents: docs.map((d) => ({
      id: d.id,
      title: d.title,
      filename: d.filename,
      sourceUrl: d.source_url,
      createdAt: toIsoOrNull(d.created_at),
      text: d.markdown_content || d.ocr_text || null,
    })),
    agents,
    recipes,
    templates,
    shares,
    usage,
    media,
    support: [...support.values()],
    meetings: { eigene: meetingRows, chats: meetingChats },
    termine: { kalender: ownCalendarRows, termine: eventRows, erinnerungen: reminderRows },
    terminumfragen: { eigene: pollRows, antworten: pollAnswers },
    reisekosten: {
      angaben: reisekostenAngaben ?? null,
      abrechnungen: reisekostenRows.map((r) => ({
        titel: r.titel,
        status: r.status,
        abrechnung: r.state,
        belege: r.belege,
        createdAt: toIsoOrNull(r.created_at),
        updatedAt: toIsoOrNull(r.updated_at),
      })),
    },
    kalender: {
      abos: calendarRows.map((r) => ({
        name: r.name,
        art: r.art,
        ...(r.art === 'file' && importedFile(r.inhalt)),
        createdAt: toIsoOrNull(r.created_at),
      })),
      links: feedRows.map((r) => ({
        projekt: r.projekt,
        arten: r.arten,
        createdAt: toIsoOrNull(r.created_at),
      })),
    },
    mailEingang: {
      adresse:
        mailAddress && mailDomain
          ? `${mailAddress.local_part}@${mailDomain}`
          : (mailAddress?.local_part ?? null),
      absender: mailSenders.map((s) => ({
        adresse: s.email,
        bestaetigtAm: toIsoOrNull(s.confirmed_at),
        createdAt: toIsoOrNull(s.created_at),
      })),
      mails: mailRows.map((m) => ({
        von: m.from_address,
        an: m.to_address,
        betreff: m.subject,
        status: m.status,
        ablehnungsgrund: m.reject_reason,
        gesendet: toIsoOrNull(m.sent_at),
        empfangen: toIsoOrNull(m.received_at),
        text: m.body_text,
        anhaenge: byMail.get(m.id) ?? [],
      })),
    },
    friends: {
      einstellungen: friendPrefRows,
      laeufe: friendRunRows,
      hinweise: friendHintRows,
      sharepics: friendSharepicRows,
      eigenePosts: ownPostRows,
      kennzahlen: ownInsightRows,
    },
  };
}
