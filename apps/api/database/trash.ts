/**
 * Die Tabellen, deren Zeilen in den Papierkorb wandern, und die eine Klausel,
 * mit der Drizzle-Leser sie ausblenden.
 *
 * Getrashte Zeilen bleiben physisch stehen und tragen `deleted_at`; jeder
 * Leser einer dieser Tabellen muss sie ausblenden. `services/trash/
 * trashReaders.vitest.ts` liest den Quelltext und hält das fest.
 * `user_documents` hat kein Drizzle-Schema und wird nur roh abgefragt.
 *
 * Bewusst NICHT hier: die Parteitage-Tabellen (`conventions`, `convention_speeches`,
 * `convention_access`, `convention_deleted_speeches`) und `system_media`. Sie gehören keiner
 * Person (kein `user_id`), tragen kein `deleted_at` und wandern nie in den Papierkorb: ein
 * Admin löscht Reden und Parteitage endgültig (`services/parteitage/deleteService.ts`, eine
 * Transaktion, Dateien erst danach), und `convention_deleted_speeches` verhindert, dass ein
 * Re-Import eine entfernte Rede stillschweigend wiederbringt. Die Wächter dürfen für sie keine
 * Trash-Klausel verlangen; `trashReaders.vitest.ts` prüft nur die Tabellen dieser Liste.
 */
import { isNull, type SQL } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';

import { calendarEvents } from './schema/calendarEvents.js';
import { chatThreads } from './schema/chat.js';
import { collaborative_documents } from './schema/collaborative.js';
import { documents } from './schema/documents.js';
import { explainables } from './schema/explainables.js';
import { customPrompts } from './schema/generators.js';
import { groups } from './schema/groups.js';
import { userKnowledge } from './schema/knowledge.js';
import { mailInboxMessages } from './schema/mailInbox.js';
import { sharedMedia } from './schema/media.js';
import { meetings } from './schema/meetings.js';
import { podcasts } from './schema/podcasts.js';
import { recurring_tasks } from './schema/recurringTasks.js';
import { reisekostenAbrechnungen } from './schema/reisekosten.js';
import { schedulePolls } from './schema/schedulePolls.js';
import { sitePosts, userSites } from './schema/sites.js';
import { studioAssets } from './schema/studioAssets.js';
import { subtitlerProjects } from './schema/subtitler.js';
import { userTemplates } from './schema/templates.js';
import { userTextForms } from './schema/textForms.js';
import { userAgents } from './schema/userAgents.js';
import { userLetterheads } from './schema/userLetterheads.js';

export const TRASHABLE_TABLES = {
  collaborative_documents,
  chat_threads: chatThreads,
  documents,
  shared_media: sharedMedia,
  subtitler_projects: subtitlerProjects,
  user_agents: userAgents,
  user_templates: userTemplates,
  user_text_forms: userTextForms,
  custom_prompts: customPrompts,
  user_sites: userSites,
  site_posts: sitePosts,
  recurring_tasks,
  user_letterheads: userLetterheads,
  user_documents: null,
  user_knowledge: userKnowledge,
  groups,
  reisekosten_abrechnungen: reisekostenAbrechnungen,
  explainables,
  podcasts,
  meetings,
  schedule_polls: schedulePolls,
  calendar_events: calendarEvents,
  studio_assets: studioAssets,
  mail_inbox_messages: mailInboxMessages,
} as const;

export type TrashableTableName = keyof typeof TRASHABLE_TABLES;

/** `WHERE deleted_at IS NULL` für einen Drizzle-Leser einer Papierkorb-Tabelle. */
export function notTrashed(table: { deleted_at: PgColumn }): SQL {
  return isNull(table.deleted_at);
}
