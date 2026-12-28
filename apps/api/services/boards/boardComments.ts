/**
 * Kommentare an Board-Karten und an Elementen eines Designs schreiben und lesen —
 * eine Tür für das Web (`boardCommentsContractRouter`), den Chat und MCP
 * (`boards_tasks`). Kommentare liegen in `board_comments`, nicht im Y.Doc. Den
 * Zugriff prüft der Aufrufer (`checkCommentAccess`, nur Boards: `checkBoardAccess`).
 */
import { type BoardCommentRow, type CommentBlock } from '@gruenerator/contracts';

import { type EntityReactionRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { addReaction as addEntityReaction } from '../entityReactions/EntityReactionsService.js';
import { createNotification } from '../notifications/NotificationService.js';

import { enqueueAgentTask } from './agentTaskService.js';
import { bumpCardComments } from './boardLiveSignalService.js';
import { buildCardEmailMetadata } from './BoardService.js';
import { recordCardActivity } from './cardActivityService.js';
import { listAssignableMembers } from './cardAssignees.js';
import { autoSubscribe } from './cardSubscriptionService.js';
import { GRUENERATOR_BOT_USER_ID } from './grueneratorBot.js';

const log = createLogger('boardComments');
const db = getPostgresInstance();

/** Ein Kommentar, der so nicht geschrieben werden kann; `status` ist die HTTP-Antwort. */
/** A refusal whose `userMessage` is a fixed German sentence, safe to show the person. */
export class BoardCommentError extends Error {
  constructor(
    readonly status: 400 | 404,
    readonly userMessage: string
  ) {
    super(userMessage);
  }
}

export function extractPlainText(blocks: CommentBlock[]): string {
  return blocks
    .map((b) => {
      if (b.type === 'mention') return `@${b.displayName ?? ''}`;
      return b.text ?? '';
    })
    .join('')
    .trim();
}

export function extractMentionedUserIds(blocks: CommentBlock[]): string[] {
  return blocks.filter((b) => b.type === 'mention' && b.userId).map((b) => b.userId!);
}

/**
 * Erwähnt werden können nur Personen, die das Dokument sehen — die Ids kommen vom
 * Client, und jede bekommt eine Meldung mit dem Text. Der Bot arbeitet nur auf Boards.
 */
async function allowedMentions(
  documentId: string,
  blocks: CommentBlock[],
  onCanvas: boolean
): Promise<string[]> {
  const ids = [...new Set(extractMentionedUserIds(blocks))];
  const people = ids.filter((id) => id !== GRUENERATOR_BOT_USER_ID);
  const members = people.length
    ? new Set((await listAssignableMembers(documentId)).map((m) => m.user_id))
    : null;
  return ids.filter((id) =>
    id === GRUENERATOR_BOT_USER_ID ? !onCanvas : members !== null && members.has(id)
  );
}

export interface CreatedBoardComment {
  comment: BoardCommentRow;
  /** The bot's 👍 when the comment mentions it. */
  botReaction: EntityReactionRow | null;
  authorName: string;
  authorAvatarRobotId: number | null;
}

/**
 * Schreibt einen Kommentar samt allem, was daran hängt: Bot-Reaktion, Abo,
 * Aktivität, Live-Signal und Benachrichtigungen (diese ohne Warten).
 */
export async function createBoardComment(input: {
  boardId: string;
  cardId: string;
  userId: string;
  blocks: CommentBlock[];
  parentId: string | null;
  boardTitle: string;
  /** Fallback, wenn das Profil kein Land trägt (X-User-Locale bzw. Chat-Locale). */
  requestLocale: string;
  /** Gesetzt, wenn `boardId` ein Design ist: ohne Bot, Karten-Abo und Aktivität. */
  canvas?: { ownerId: string };
}): Promise<CreatedBoardComment> {
  const { boardId, cardId, userId, blocks, parentId, canvas } = input;

  if (parentId) {
    const parentCheck = await db.query<{ id: string; parent_id: string | null }>(
      `SELECT id, parent_id FROM board_comments WHERE id = $1 AND board_id = $2`,
      [parentId, boardId]
    );
    if (parentCheck.length === 0) {
      throw new BoardCommentError(404, 'Elternkommentar nicht gefunden');
    }
    if (parentCheck[0].parent_id) {
      throw new BoardCommentError(400, 'Nur eine Antwortebene erlaubt');
    }
  }

  const content = extractPlainText(blocks);
  const mentionedUserIds = await allowedMentions(boardId, blocks, !!canvas);

  const rows = await db.query<BoardCommentRow>(
    `INSERT INTO board_comments (board_id, card_id, parent_id, user_id, content, blocks, mentioned_user_ids)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      boardId,
      cardId,
      parentId,
      userId,
      content,
      JSON.stringify(blocks),
      mentionedUserIds.length > 0 ? mentionedUserIds : '{}',
    ]
  );

  const comment = rows[0];

  // Mentioning the bot delegates an async task (below). Acknowledge it
  // instantly with a 👍 from the bot on the triggering comment, so the user
  // sees "I'm on it" right away — the actual answer follows from the worker.
  let botReaction: EntityReactionRow | null = null;
  if (mentionedUserIds.includes(GRUENERATOR_BOT_USER_ID)) {
    botReaction = await addEntityReaction(
      GRUENERATOR_BOT_USER_ID,
      'board_comment',
      comment.id,
      '👍'
    );
  }

  // Commenter becomes a watcher; record the activity for the unified feed.
  if (!canvas) {
    void autoSubscribe(boardId, cardId, userId, 'comment');
    void recordCardActivity({
      boardId,
      cardId,
      userId,
      type: 'comment_added',
      payload: { commentId: comment.id },
    });
  }

  const profile = await db.query<{
    display_name: string | null;
    avatar_robot_id: number | null;
  }>(`SELECT display_name, avatar_robot_id FROM profiles WHERE id = $1`, [userId]);

  const authorName = profile[0]?.display_name ?? 'Unbekannt';

  // Surface the new comment (and any bot 👍) live to other clients.
  void bumpCardComments(boardId, cardId);

  fireCommentNotifications({
    boardId,
    boardTitle: input.boardTitle,
    cardId,
    commentId: comment.id,
    authorId: userId,
    authorName,
    content,
    parentId,
    mentionedUserIds,
    requestLocale: input.requestLocale,
    ...(canvas && { canvas }),
  }).catch((err: unknown) => {
    log.warn('Failed to send comment notifications', { error: errMsg(err) });
  });

  return {
    comment,
    botReaction,
    authorName,
    authorAvatarRobotId: profile[0]?.avatar_robot_id ?? null,
  };
}

export interface BoardCommentSummary {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  parentId: string | null;
}

/** Die Kommentare einer Karte in Schreibreihenfolge, Antworten mit `parentId`. */
export async function listBoardComments(
  boardId: string,
  cardId: string
): Promise<BoardCommentSummary[]> {
  const rows = await db.query<{
    id: string;
    author_name: string | null;
    content: string | null;
    created_at: string | Date;
    parent_id: string | null;
  }>(
    `SELECT bc.id, p.display_name AS author_name, bc.content, bc.created_at, bc.parent_id
     FROM board_comments bc
     LEFT JOIN profiles p ON bc.user_id = p.id
     WHERE bc.board_id = $1 AND bc.card_id = $2
     ORDER BY bc.created_at ASC
     LIMIT 200`,
    [boardId, cardId]
  );
  return rows.map((r) => ({
    id: r.id,
    author: r.author_name ?? 'Unbekannt',
    text: r.content ?? '',
    createdAt: new Date(r.created_at).toISOString(),
    parentId: r.parent_id,
  }));
}

// ── Notification helpers (fire-and-forget) ────────────────────────────────────

function errMsg(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface CommentNotificationParams {
  boardId: string;
  boardTitle: string;
  cardId: string;
  commentId: string;
  authorId: string;
  authorName: string;
  content: string;
  parentId: string | null;
  mentionedUserIds: string[];
  /** Fallback, wenn das Profil kein Land trägt (X-User-Locale der Anfrage). */
  requestLocale: string;
  canvas?: { ownerId: string };
}

async function fireCommentNotifications(params: CommentNotificationParams): Promise<void> {
  const {
    boardId,
    boardTitle,
    cardId,
    commentId,
    authorId,
    authorName,
    content,
    parentId,
    mentionedUserIds,
    requestLocale,
    canvas,
  } = params;

  const snippet = content.length > 80 ? content.slice(0, 80) + '…' : content;
  const actionUrl = canvas
    ? `/studio/canvas/${boardId}?element=${encodeURIComponent(cardId)}&comment=${commentId}`
    : `/boards/${boardId}?card=${cardId}&comment=${commentId}`;
  const notifiedUserIds = new Set<string>();

  // Card snapshot (once per comment) + the full comment text for the rich email.
  const cardMeta = canvas
    ? { canvasId: boardId, canvasTitle: boardTitle }
    : await buildCardEmailMetadata(boardId, cardId, boardTitle);
  const eventText = content.length > 400 ? `${content.slice(0, 400).trimEnd()}…` : content;
  // `eventText` makes the mail a card preview („Aufgabe öffnen“); a design gets the plain mail.
  const cardEventText = canvas ? {} : { eventText };

  // Recipient resolution stays sequential (dedup + bot handling), but the
  // notification dispatches run concurrently — matching the attachment fan-out.
  const tasks: Promise<unknown>[] = [];

  for (const mentionedId of mentionedUserIds) {
    if (mentionedId === authorId) continue;

    // Mentioning the bot delegates the comment as an async task instead of
    // sending a notification (the bot has no inbox). Fire-and-forget like the
    // surrounding notification dispatch.
    if (mentionedId === GRUENERATOR_BOT_USER_ID) {
      const localeRows = await db.query<{ locale: string }>(
        `SELECT locale FROM profiles WHERE id = $1`,
        [authorId]
      );
      void enqueueAgentTask({
        boardId,
        cardId,
        triggerCommentId: commentId,
        requestedBy: authorId,
        taskText: content,
        locale: localeRows[0]?.locale ?? requestLocale,
      }).catch((err: unknown) => {
        log.warn('Failed to enqueue agent task', { error: errMsg(err) });
      });
      continue;
    }

    notifiedUserIds.add(mentionedId);

    tasks.push(
      createNotification({
        userId: mentionedId,
        type: 'board_user_mentioned',
        title: `${authorName} hat dich erwähnt`,
        body: snippet,
        actionUrl,
        metadata: { ...cardMeta, commentId, ...cardEventText },
        groupKey: `board-comment-${boardId}-${cardId}`,
      }).catch(() => null)
    );
  }

  if (parentId) {
    const parentRows = await db.query<{ user_id: string }>(
      `SELECT user_id FROM board_comments WHERE id = $1`,
      [parentId]
    );

    const parentAuthorId = parentRows[0]?.user_id;
    if (
      parentAuthorId &&
      parentAuthorId !== authorId &&
      parentAuthorId !== GRUENERATOR_BOT_USER_ID &&
      !notifiedUserIds.has(parentAuthorId)
    ) {
      notifiedUserIds.add(parentAuthorId);

      tasks.push(
        createNotification({
          userId: parentAuthorId,
          type: 'board_comment_reply',
          title: `${authorName} hat auf deinen Kommentar geantwortet`,
          body: snippet,
          actionUrl,
          metadata: { ...cardMeta, commentId, parentId, ...cardEventText },
          groupKey: `board-comment-${boardId}-${cardId}`,
        }).catch(() => null)
      );
    }
  }

  const cardCreatorRows = await db.query<{ user_id: string }>(
    `SELECT DISTINCT bc.user_id
     FROM board_comments bc
     WHERE bc.board_id = $1 AND bc.card_id = $2 AND bc.user_id != $3
     LIMIT 20`,
    [boardId, cardId, authorId]
  );

  // A card's people follow it by assignment; a design's owner would otherwise never
  // learn that somebody commented on it.
  const followers = cardCreatorRows.map((row) => row.user_id);
  if (canvas && canvas.ownerId !== authorId) followers.unshift(canvas.ownerId);

  for (const followerId of followers) {
    if (followerId === GRUENERATOR_BOT_USER_ID) continue;
    if (notifiedUserIds.has(followerId)) continue;
    notifiedUserIds.add(followerId);

    tasks.push(
      createNotification({
        userId: followerId,
        type: 'board_comment_added',
        title: `${authorName} hat in "${boardTitle}" kommentiert`,
        body: snippet,
        actionUrl,
        metadata: { ...cardMeta, commentId, ...cardEventText },
        groupKey: `board-comment-${boardId}-${cardId}`,
      }).catch(() => null)
    );
  }

  await Promise.all(tasks);
}
