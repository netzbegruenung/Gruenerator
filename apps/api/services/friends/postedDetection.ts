/**
 * „Gepostet" erkennen: hat die Person einen Vorschlag selbst veröffentlicht?
 *
 * Gesehen wird nur, was `social_media_examples` ohnehin enthält — also Posts von
 * Konten im Roster. Die Person hinterlegt ihr Konto in Solis Einstellungen
 * (`friend_prefs.own`, Feld `account`);
 * ohne Konto oder ohne Treffer im Roster passiert nichts (kein Signal, kein Fehler).
 *
 * Die Posts tragen ihre Vektoren schon. Deshalb wird der Vorschlagstext einmal
 * eingebettet (derselbe Dienst wie beim Indexieren) und eine einzige
 * Vektorsuche gegen das Konto im Datumsfenster gefahren — kein Einbetten je Post.
 */
import { type FriendSignalKind } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getQdrantInstance } from '../../database/services/QdrantService/index.js';
import { createLogger } from '../../utils/logger.js';
import { mistralEmbeddingService } from '../mistral/index.js';

import { SHAREPIC_FAILED_NOTE } from './friendSharepic.js';
import { recordSignal } from './friendSignals.js';
import {
  buildSocialPostFilter,
  SOCIAL_COLLECTION,
  toSocialPost,
  type SocialPost,
} from './socialPosts.js';

const log = createLogger('friends:posted-detection');

/**
 * Ungemessen. Kosinus von mistral-embed liegt bei unverwandten deutschen
 * politischen Texten häufig schon um 0,8; mit 0,80 würde ein beliebiger Post
 * des Kontos als „gepostet" gelten. Ein falsches „gepostet" bläht die Quoten
 * auf, ein verpasstes kostet nur ein Signal — deshalb bewusst hoch angesetzt.
 */
export const POSTED_MIN_SIMILARITY = 0.9;
/** Ein Post gilt als Umsetzung, wenn er am Tag des Vorschlags bis so viele Tage danach erscheint. */
export const POSTED_MAX_DAYS_AFTER = 3;
/** Höchstens so viele Vorschläge je Takt prüfen (ein Einbetten + eine Suche je Vorschlag). */
const MAX_CANDIDATES = 50;
/**
 * Höchstens ein Durchlauf je Prozess in diesem Abstand: der Friend-Takt läuft alle
 * zehn Minuten in jedem Cluster-Prozess, die Social-Posts kommen aber nur täglich neu.
 */
export const DETECTION_INTERVAL_MS = 6 * 60 * 60 * 1000;
let lastDetectionAt = 0;
const SEARCH_LIMIT = 10;
const MAX_TEXT_CHARS = 2000;
const DAY_MS = 86_400_000;

const POSTED_KIND: FriendSignalKind = 'posted_detected';

/** `source_account` steht ohne führendes @ im Index; Eingaben wie " @gruene_x " passen sonst nie. */
export function normalizeAccount(account: string): string {
  return account.trim().replace(/^@+/, '').trim();
}

/** Erster Treffer ab `POSTED_MIN_SIMILARITY`, veröffentlicht 0–3 Tage nach `day`. */
export function matchPostedSuggestion(
  suggestion: { day: string },
  hits: Array<{ post: SocialPost; score: number }>
): SocialPost | null {
  const start = Date.parse(suggestion.day);
  if (Number.isNaN(start)) return null;
  const end = start + (POSTED_MAX_DAYS_AFTER + 1) * DAY_MS;
  for (const { post, score } of hits) {
    if (score < POSTED_MIN_SIMILARITY) continue;
    const at = Date.parse(post.publishedAt);
    if (at >= start && at < end) return post;
  }
  return null;
}

/** So beginnt jede Zeile der Belegliste (`composeMessage`); ohne Link nur Dateien und Termine. */
export const EVIDENCE_LINE = /^- (\[|Datei „|Termin „)/;

/**
 * Nur der Vorschlag selbst: `composeMessage` hängt an die Nachricht den Hinweis
 * auf ein gescheitertes Sharepic und die Belegliste an (Zitate fremder Posts).
 * Beides gehört nicht zum Vorschlag und drückt die Ähnlichkeit zum Posting.
 * Die Nachricht selbst enthält keine Links (`validateDecision`), eine Zeile
 * „- [“ ist also immer ein Beleg. Belege ohne Link erkennt `EVIDENCE_LINE`.
 */
export function suggestionText(content: string): string {
  return content
    .split('\n\n')
    .filter(
      (part) =>
        part.trim() !== SHAREPIC_FAILED_NOTE &&
        !part.split('\n').every((line) => EVIDENCE_LINE.test(line))
    )
    .join('\n\n');
}

interface Candidate {
  user_id: string;
  message_id: string;
  day: string;
  account: string;
  content: string;
}

async function loadCandidates(): Promise<Candidate[]> {
  return (await getPostgresInstance().query(
    `SELECT r.user_id::text AS user_id, r.message_id::text AS message_id,
            to_char(r.day, 'YYYY-MM-DD') AS day, fp.own->>'account' AS account,
            m.content AS content
     FROM friend_runs r
     JOIN friend_prefs fp ON fp.user_id = r.user_id AND fp.friend_id = r.friend_id
     JOIN chat_messages m ON m.id = r.message_id
     WHERE r.friend_id = 'social' AND r.outcome = 'posted' AND r.message_id IS NOT NULL
       -- Ältere Vorschläge können kein Posting im Fenster day..day+${POSTED_MAX_DAYS_AFTER} mehr finden.
       AND r.day >= CURRENT_DATE - ${POSTED_MAX_DAYS_AFTER + 1}
       AND fp.own->>'account' <> ''
       AND NOT EXISTS (
         SELECT 1 FROM friend_signals s
         WHERE s.user_id = r.user_id AND s.friend_id = r.friend_id AND s.day = r.day
           AND s.kind = $1
       )
     ORDER BY r.day DESC
     LIMIT ${MAX_CANDIDATES}`,
    [POSTED_KIND]
  )) as Candidate[];
}

async function searchAccountPosts(
  vector: number[],
  account: string,
  day: string
): Promise<Array<{ post: SocialPost; score: number }>> {
  const until = new Date(Date.parse(day) + (POSTED_MAX_DAYS_AFTER + 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  const qdrant = getQdrantInstance();
  await qdrant.init();
  const client = qdrant.readClient(SOCIAL_COLLECTION);
  const { points } = await client.query(SOCIAL_COLLECTION, {
    query: vector,
    filter: buildSocialPostFilter({ since: day, until, account, limit: SEARCH_LIMIT }),
    limit: SEARCH_LIMIT,
    with_payload: true,
  });
  const hits: Array<{ post: SocialPost; score: number }> = [];
  for (const point of points) {
    const post = toSocialPost(point.payload);
    if (post) hits.push({ post, score: point.score });
  }
  return hits;
}

/** Anzahl geschriebener `posted_detected`-Signale. Wirft nie. */
export async function detectPostedSuggestions(now = Date.now()): Promise<number> {
  if (now - lastDetectionAt < DETECTION_INTERVAL_MS) return 0;
  lastDetectionAt = now;
  try {
    const candidates = await loadCandidates();
    if (candidates.length === 0) return 0;
    await mistralEmbeddingService.init();
    let written = 0;
    for (const c of candidates) {
      try {
        const vector = await mistralEmbeddingService.generateEmbedding(
          suggestionText(c.content).slice(0, MAX_TEXT_CHARS)
        );
        const account = normalizeAccount(c.account);
        if (!account) continue;
        const hits = await searchAccountPosts(vector, account, c.day);
        if (!matchPostedSuggestion({ day: c.day }, hits)) continue;
        if (await recordSignal(c.user_id, { messageId: c.message_id }, POSTED_KIND)) written++;
      } catch (err) {
        log.warn(
          `Erkennung für Nachricht ${c.message_id} fehlgeschlagen: ${(err as Error).message}`
        );
        return written;
      }
    }
    return written;
  } catch (err) {
    log.warn(`Gepostet-Erkennung fehlgeschlagen: ${(err as Error).message}`);
    return 0;
  }
}
