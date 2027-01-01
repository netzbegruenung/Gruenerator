/** Der Vertrag zwischen dem Rahmen eines Friend-Laufs und dem, was ein Friend baut. */
import { type FriendId } from '@gruenerator/contracts';

import type { Finish } from './friendLedger.js';
import type { FriendProfile } from './friendProfile.js';
import type { FriendThread } from './friendThread.js';
import type { PoolClient } from 'pg';

export interface FriendRunContext {
  userId: string;
  friendId: FriendId;
  day: string;
  now: Date;
  profile: FriendProfile;
  thread: FriendThread;
}

export interface FriendPost {
  outcome: 'posted';
  reason: string;
  content: string;
  refs: string[];
  seen: string[];
  /** Die Nachricht nennt private Inhalte; der Chat wird vor dem Speichern markiert. */
  privateContent?: boolean;
  /** Letzte Nachricht, die der Friend beim Bauen kannte. */
  expectedLast: string | null;
  traits: Pick<Finish, 'kind' | 'topic' | 'landesverband' | 'locale' | 'sharepicVariantId'>;
  /** Zusätze in `tool_results`: `toolCalls`, `followUpSuggestions`. */
  toolResults?: Record<string, unknown>;
  /** Läuft in derselben Transaktion wie die Nachricht. */
  onInsert?: (client: PoolClient) => Promise<void>;
  notice: {
    type: 'friend_message' | 'daily_briefing';
    title: string;
    body: string;
    push: boolean;
    mail: { title: string; message: string; withSharepic: boolean } | null;
  };
}

export type FriendOutcome =
  | FriendPost
  | { outcome: 'silent'; reason: string; refs?: string[]; seen?: string[] }
  | { outcome: 'failed'; reason: string; shared?: boolean };

export type FriendCompose = (ctx: FriendRunContext) => Promise<FriendOutcome>;
