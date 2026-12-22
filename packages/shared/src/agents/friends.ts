/**
 * Grünerator Friends: spezialisierte, dauerhafte Chats, die sich von sich aus
 * melden. Ein Friend ist ein System-Agent (Persona im internen Repo) plus genau
 * ein Thread je Person (`chat_threads.friend_id`).
 *
 * Die Id ist F0 (`friendIdSchema` in `@gruenerator/contracts`, gespeichert in
 * `chat_threads.friend_id` und `friend_runs`); Titel und Beschreibung sind F2.
 */
import { type FriendId } from '@gruenerator/contracts';

import { type AgentIconKey } from './agentIcons.js';

export interface FriendDefinition {
  id: FriendId;
  /** System agent that answers in the friend thread (`definitions/<agentId>.md`). */
  agentId: string;
  title: string;
  /** Was der Friend ist; steht überall beim Namen, wo er zuerst auftaucht. */
  subtitle: string;
  description: string;
  iconKey: AgentIconKey;
}

export const FRIENDS = [
  {
    id: 'social',
    agentId: 'gruenerator-friend-social',
    title: 'Soli',
    subtitle: 'Social-Media-Friend',
    description:
      'Dein Social-Media-Friend: kennt die Posts der Grünen, sagt dir, was gerade läuft, und meldet sich, wenn es einen Anlass zum Posten gibt.',
    iconKey: 'megaphone',
  },
] as const satisfies readonly FriendDefinition[];

const BY_ID = new Map<string, FriendDefinition>(FRIENDS.map((f) => [f.id, f]));
const BY_AGENT = new Map<string, FriendDefinition>(FRIENDS.map((f) => [f.agentId, f]));

export function getFriend(id: FriendId): FriendDefinition {
  const friend = BY_ID.get(id);
  if (!friend) throw new Error(`Unknown friend: ${id}`);
  return friend;
}

/** The friend a chat turn runs as, if its agent is a friend agent. */
export function friendForAgent(agentId: string | null | undefined): FriendDefinition | null {
  return agentId ? (BY_AGENT.get(agentId) ?? null) : null;
}

/** Gehört die Agent-Id einem Friend? Abgeleitet aus der Registry, keine zweite Liste. */
export function isFriendAgentId(agentId: string | null | undefined): boolean {
  return friendForAgent(agentId) !== null;
}
