// Text normalization utilities for German text search
export {
  foldUmlauts,
  normalizeUnicodeNumbers,
  normalizeQuery,
  normalizeText,
  tokenizeQuery,
  generateQueryVariants,
  containsNormalized,
} from './textNormalization.js';

// Stable citation keys for search hits (shared by both MCP servers)
export { buildSourceRef, canonicalizeSourceUrl, type SourceRefInput } from './sourceRefs.js';
export { formatResearchHitCount, formatResearchScore } from './researchHitLabel.js';

// String distance and similarity utilities
export {
  levenshteinDistance,
  normalizeForNameMatch,
  calculateNameSimilarity,
  findBestMatch,
} from './stringDistance.js';

// Tailwind CSS class merging utility
export { cn } from './cn.js';
export { formatAudioDuration } from './formatAudioDuration.js';

// HTML tag stripping with entity decoding
export { stripHtmlTags } from './stripHtmlTags.js';

// HTML entity decoding (named incl. umlauts, decimal, hex) — no tag stripping
export { decodeHtmlEntities } from './decodeHtmlEntities.js';

// HTML entity escaping for safe markup embedding
export { escapeHtml } from './escapeHtml.js';

// German relative time formatting
export { formatRelativeTime } from './formatRelativeTime.js';
export type { FormatRelativeTimeOptions } from './formatRelativeTime.js';

// Resource URL slug helpers (Notion-style: name-prefix + stable 6-char suffix)
export {
  slugifyName,
  slugSuffixFrom,
  generateSlugSuffix,
  buildNotebookSlug,
  buildGroupSlug,
  buildChatbotSlug,
  buildChatThreadSlug,
  buildVideoProjectSlug,
  extractSlugSuffix,
  shareLinkKey,
} from './slug.js';

// Chat thread titles — the sidebar budget and the word-boundary clamp,
// shared so the server's writers and the client's optimistic title agree
export { MAX_THREAD_TITLE_CHARS, clampThreadTitle } from './threadTitle.js';

// Nextcloud share links — one parser for API, web and the chat classifier
export {
  parseCloudShareLink,
  checkCloudShareLink,
  isCloudShareUrl,
  looksLikeCloudSharePath,
  type ParsedCloudShareLink,
  type CloudShareLinkCheck,
  type CloudShareLinkProblem,
} from './cloudShareLink.js';

// Usage-based ranking (favourites-first ordering for notebooks & agents)
export { compareUsageStats, rankByUsage, sortByUsage } from './usageRanking.js';
export type { UsageStat, UsageMap } from './usageRanking.js';

// MCP connector brand colours (shared by settings + chat mention picker)
export { mcpBrandColor } from './mcpBrand.js';

// Time-of-day + locale-aware greeting (web Workplace + mobile Chat home)
export { getGreeting, isPrideMonth, type GreetingOptions } from './greeting.js';

// Data-URL-Parsing (base64) — payload-sicher, siehe dataUrl.ts
export {
  parseDataUrl,
  extractBase64,
  stripDataUrlPrefix,
  isDataUrl,
  decodedByteLength,
  type ParsedDataUrl,
} from './dataUrl.js';

// Natural-language notebook/research query parser (region/date/topic/persons)
export {
  activeFiltersToApi,
  containsWord,
  describeParsedFilters,
  findNamedRegion,
  mergeParsedFilters,
  parsedSearchScope,
  parseResearchIntent,
  type ActiveFilters,
  type ParseContext,
  type ParsedFilterChip,
  type ParsedResearchIntent,
  type ResearchFacetVocabulary,
  type ResearchRegion,
} from './researchIntent.js';
export { datePresets, daysAgo, isoDay, type DatePreset, type DateRange } from './researchDates.js';

// Durable mention tokens (@[Label](type:id)) — shared FE/BE spec
export {
  buildMentionToken,
  parseMentionTokens,
  sanitizeMentionTokens,
  hasMentionTokens,
  mentionTokenRegex,
} from './mentionTokens.js';
export type { MentionToken, MentionTokenType } from './mentionTokens.js';

// Erwähnungen in Projekt-Beiträgen (@[Name](user:uuid), @alle)
export {
  buildMemberMention,
  groupMentionSegments,
  groupMentionsFromDraft,
  groupMentionsToDraft,
  groupMentionsToPlain,
  parseGroupMentions,
} from './groupMentions.js';
export type { GroupMentionPick, GroupMentionSegment } from './groupMentions.js';

// Source links ([Titel](quelle:N)) — citation-backed document links, FE/BE spec
export {
  SOURCE_LINK_SCHEME,
  sourceLinkRegex,
  citationReferenceRegex,
  parseSourceLinkHref,
  sourceLinksToCitations,
} from './sourceLinks.js';
export { groupCitationsBySource, withSourcesMarkdown } from './sourcesAppendix.js';
export type { CitationSourceGroup, ExportCitation } from './sourcesAppendix.js';

// German-aware sentence boundaries — read-aloud pipelining (voice) and
// server-side chunking of long texts for Grünerator Voice (api)
export { splitSentences } from './sentenceSplitter.js';
export type { SplitResult } from './sentenceSplitter.js';

// Reason labels for the report dialog (web) and report sheet (mobile)
export { CONTENT_REPORT_REASON_LABELS, CONTENT_REPORT_REASONS } from './contentReportReasons.js';

// Board-Karten: Erledigt-Spalte und Zuständigkeit (Web-Board und Tagesbriefing)
export {
  BOARD_STATUS_FIELD_ID,
  addBoardStatusColumns,
  applyBoardAssigneeChange,
  applyBoardCardChanges,
  BOARD_COLUMN_COLORS,
  BOARD_FIELD_IDS,
  BOARD_LABEL_COLORS,
  boardAssigneeUserIds,
  boardStatusOptions,
  buildBoardCardRow,
  dedupeBoardEntries,
  getBoardDoneStatusId,
  isNewBoardCard,
  parseBoardAssignees,
  parseBoardChecklists,
  parseBoardLinkedDocs,
  removeBoardEntry,
  replaceBoardEntry,
  resolveBoardStatusId,
  serializeBoardAssignees,
  withExplicitBoardDone,
} from './boardCards.js';
export { applyBoardOps } from './boardOps.js';
export type { BoardDocJson, BoardFieldJson, BoardOpsChanged, BoardOpsResult } from './boardOps.js';
export type {
  BoardAssignee,
  BoardAssigneeChange,
  BoardCardChangeResult,
  BoardChecklistGroup,
  BoardChecklistItem,
  BoardLinkedDoc,
  BoardCardChanges,
  BoardColumnsAddResult,
  BoardRowJson,
  BoardStatusOption,
  BoardYArrayLike,
  NewBoardCard,
} from './boardCards.js';

// Parteitag-Import: Manifest-Dateien und Warten auf einen langsamen Import (Skript und Admin-Reiter)
export { formatDateRange } from './formatDateRange.js';
export { isStillRunning, manifestFiles, waitForHashes } from './parteitagImport.js';
export type { ManifestFile } from './parteitagImport.js';
export {
  compareSpeechesByPlace,
  formatSpeechDuration,
  groupSpeechesByDay,
  SEAT_TYPE_LABEL,
  seatTypeOfPlace,
  sentenceAt,
  speechDisplayPlace,
  speechKeywords,
  speechMatchesSearch,
  speechPersonName,
  transcriptParagraphs,
} from './parteitagSpeeches.js';
export type { SpeechDayGroup, TranscriptSentence } from './parteitagSpeeches.js';

// Origin allowlist for images in model-written Markdown (web and mobile renderers)
export { isAllowedMarkdownImageSrc } from './markdownImageOrigin.js';

// Plain-file exports of Markdown (.txt, .csv) — chat answers and the document editor
export { markdownTables, markdownToPlainText, toCsv } from './textExport.js';

// A whole calendar as .ics
export { calendarToIcs } from './ics.js';

// Dates of a Terminumfrage as text and as .ics
export {
  bestPollOption,
  bestPollOptions,
  formatPollDay,
  formatPollSlot,
  formatPollSpan,
  pollDayParts,
  pollSlotToIcs,
  pollTime,
} from './schedulePolls.js';

// Consent, date and length of a meeting as text, and where it opens (web, mobile, API)
export {
  CALENDAR_REMINDER_TEXT,
  appointmentPath,
  appointmentProjectRef,
  evaluationPath,
  formatMeetingDay,
  formatMeetingDuration,
  MEETING_CONSENT,
  meetingPath,
  projectCalendarPath,
} from './meetings.js';

// The calendar as a list: what is still to come, by day (web widget, mobile)
export {
  addDays,
  agendaDays,
  berlinDay,
  CALENDAR_SOURCE_TEXT,
  entryTimeLabel,
  upcomingEntries,
} from './calendarAgenda.js';

// „Zuletzt": chats and all other formats in one list
export { mergeRecents, type MergedRecent, type MergedRecents } from './mergeRecents.js';
