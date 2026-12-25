/**
 * Was ein Friend im Chat von der Person schon weiß, bevor er ein Werkzeug ruft:
 * ihre nächsten offenen Karten und die Namen ihrer verbundenen Ordner, dazu der
 * Konnektor, den sie ihm in den Einstellungen gegeben hat. Projekt, Anweisungen
 * und Projekt-Aufgaben kommen wie in jedem Projekt-Chat aus dem Thread.
 *
 * Der Block steht auch in Antworten ohne Werkzeuge („Schreib einen Post"), wo
 * der Friend sonst nichts von der Person sähe. Eine Quelle, die nicht
 * antwortet, fehlt darin; der Turn läuft weiter.
 */
import { type FriendId } from '@gruenerator/contracts';

import { embedUntrusted } from '../../routes/chat/services/untrustedContent.js';
import { createLogger } from '../../utils/logger.js';
import { withTimeout } from '../../utils/withTimeout.js';
import { listMyOpenCards, type MyOpenCard } from '../boards/myOpenCards.js';
import { listAllCloudRoots } from '../files/index.js';

import { canUseFriend } from './friendAccess.js';
import { getFriendPrefs } from './friendPrefs.js';
import { cloudRootLabel } from './friendSources.js';

const log = createLogger('friends:chat-context');

const TIMEOUT_MS = 2500;
const CARDS_MAX = 8;
const FOLDERS_MAX = 10;
const TITLE_MAX = 120;

export interface FriendChatContext {
  friendId: FriendId;
  /** Ob die Person Soli benutzen darf: nur dann verweist ein anderer Friend für Posts dorthin. */
  hasSocial: boolean;
  cards: MyOpenCard[];
  /** Anzeigenamen der verbundenen Ordner und Ablagen. */
  folders: string[];
  connectorId: string | null;
}

async function safe<T>(what: string, fallback: T, load: () => Promise<T>): Promise<T> {
  try {
    return await withTimeout(load(), TIMEOUT_MS, `friend ${what}`);
  } catch (error) {
    log.warn(`${what} skipped: ${(error as Error).message}`);
    return fallback;
  }
}

export async function loadFriendChatContext(
  userId: string,
  friendId: FriendId
): Promise<FriendChatContext> {
  const [cards, folders, connectorId, hasSocial] = await Promise.all([
    safe<MyOpenCard[]>('cards', [], async () =>
      (await listMyOpenCards(userId, { ownUnassigned: true })).slice(0, CARDS_MAX)
    ),
    safe<string[]>('folders', [], async () =>
      (await listAllCloudRoots(userId))
        .filter((root) => root.isActive)
        .slice(0, FOLDERS_MAX)
        .map(cloudRootLabel)
    ),
    safe<string | null>(
      'connector',
      null,
      async () => (await getFriendPrefs(userId, friendId)).connectorId
    ),
    safe('social access', false, () => canUseFriend({ id: userId }, 'social')),
  ]);
  return { friendId, hasSocial, cards, folders, connectorId };
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);

/** Wohin Bitten um Posts gehen; nur für Groala, Soli schreibt sie selbst. */
function postsSection({ friendId, hasSocial }: FriendChatContext): string {
  if (friendId !== 'assistenz') return '';
  const rule = hasSocial
    ? 'Die Person hat auch Soli, den Social-Media-Friend. Bittet sie um Posts für Social Media, verweise sie in den Chat mit Soli.'
    : 'Posts für Social Media schreibst du selbst, mit dem passenden Rezept.';
  return `\n\n## POSTS FÜR SOCIAL MEDIA\n\n${rule}`;
}

function workSection(context: FriendChatContext): string {
  const parts: string[] = [];
  if (context.cards.length > 0) {
    const lines = context.cards.map(
      (c) =>
        `- ${oneLine(c.title)}${c.dueDate ? ` · fällig ${c.dueDate}` : ''} · Board „${oneLine(c.boardTitle)}“ (boardId=${c.boardId}, cardId=${c.cardId})`
    );
    parts.push(`Offene Karten, die fälligsten zuerst:\n${lines.join('\n')}`);
  }
  if (context.folders.length > 0) {
    parts.push(`Verbundene Ordner:\n${context.folders.map((f) => `- ${oneLine(f)}`).join('\n')}`);
  }
  if (parts.length === 0) return '';
  return `\n\n## WORAN DIE PERSON ARBEITET\n\n${embedUntrusted('eigene_inhalte', parts.join('\n\n'))}\n\nNimm das als Stoff, wenn es zur Bitte passt, und dräng es nicht auf. Was hier nicht steht, weißt du nicht: Behaupte nichts über den Inhalt einer Karte oder eines Ordners, den du nicht gelesen hast.`;
}

/** Die Prompt-Abschnitte eines Friend-Chats; leer außerhalb davon. */
export function formatFriendContext(context: FriendChatContext | null | undefined): string {
  return context ? workSection(context) + postsSection(context) : '';
}
