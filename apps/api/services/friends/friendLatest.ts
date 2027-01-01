/** Was ein Friend zuletzt von sich aus schrieb, für seine Karte auf `/friends`. */
import {
  friendBriefingSchema,
  sharepicVariantSchema,
  type FriendId,
  type FriendLatestResponse,
  type SharepicVariant,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

import { EVIDENCE_LINE, suggestionText } from './postedDetection.js';

type Latest = NonNullable<FriendLatestResponse['latest']>;

interface ToolResults {
  briefing?: unknown;
  toolCalls?: Array<{ toolName?: string; result?: { variants?: unknown[] } }>;
}

interface LatestRow {
  message_id: string;
  day: string;
  content: string;
  tool_results: ToolResults | null;
  feedback: Latest['feedback'];
}

const LINKED = /^- \[((?:\\.|[^\]\\])*)\]\((\S+?)\)(?::|$)/;

/** Aus der Belegliste (`composeMessage`): Konto oder Titel, ohne Datum und Zitat. */
function sourcesOf(content: string): Latest['sources'] {
  return content
    .split('\n')
    .filter((line) => EVIDENCE_LINE.test(line))
    .map((line) => {
      const linked = LINKED.exec(line);
      const label = (linked?.[1] ?? line.slice(2)).replace(/\\(.)/g, '$1');
      return { label: label.replace(/, (?:fällig )?\d[^“,]*$/, ''), url: linked?.[2] ?? null };
    });
}

function sharepicOf(tool: ToolResults | null): SharepicVariant | null {
  const call = tool?.toolCalls?.find((c) => c.toolName === 'sharepic');
  return sharepicVariantSchema.safeParse(call?.result?.variants?.[0]).data ?? null;
}

export async function loadFriendLatest(
  userId: string,
  friendId: FriendId,
  today: string
): Promise<FriendLatestResponse> {
  const db = getPostgresInstance();
  const [runs, messages] = await Promise.all([
    db.query(
      `SELECT outcome AS today,
              EXISTS(SELECT 1 FROM friend_hints h
                     WHERE h.user_id = r.user_id AND h.friend_id = r.friend_id AND h.day = r.day
                       AND h.outcome = 'posted' AND h.message_id IS NOT NULL) AS hinted
       FROM friend_runs r WHERE r.user_id = $1 AND r.friend_id = $2 AND r.day = $3`,
      [userId, friendId, today]
    ),
    db.query(
      `SELECT m.id::text AS message_id, r.day::text AS day, m.content, m.tool_results, r.feedback
       FROM friend_runs r
       JOIN chat_messages m ON m.id = r.message_id
       JOIN chat_threads t ON t.id = m.thread_id AND t.deleted_at IS NULL
       WHERE r.user_id = $1 AND r.friend_id = $2 AND r.outcome = 'posted' AND t.user_id = $1
       ORDER BY r.day DESC LIMIT 1`,
      [userId, friendId]
    ),
  ]);
  const run = runs[0] as Pick<FriendLatestResponse, 'today' | 'hinted'> | undefined;
  const row = messages[0] as unknown as LatestRow | undefined;
  return {
    today: run?.today ?? null,
    ...(run?.hinted && { hinted: true }),
    latest: row
      ? {
          messageId: row.message_id,
          day: row.day,
          text: suggestionText(row.content),
          sources: sourcesOf(row.content),
          sharepic: sharepicOf(row.tool_results),
          briefing: friendBriefingSchema.safeParse(row.tool_results?.briefing).data ?? null,
          feedback: row.feedback,
        }
      : null,
  };
}
