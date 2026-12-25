import { VISIBLE_SLIM_AGENTS, type AgentIconKey } from '@gruenerator/shared/agents';

import type { IconType } from 'react-icons';

import {
  PiSparkle,
  PiMegaphone,
  PiBuildings,
  PiMagnifyingGlass,
  PiChatsCircle,
  PiMicrophone,
  PiBookOpenText,
  PiHandHeart,
  PiFileText,
  PiBird,
  PiImage,
  PiImagesSquare,
  PiSquaresFour,
  PiTable,
  PiProjectorScreenChart,
  PiScales,
  PiBank,
  PiEnvelopeSimple,
  PiListChecks,
  PiGavel,
} from '@/config/shellIcons.generated';

/**
 * Concept key → react-icons component. The key set is owned by
 * `AGENT_ICON_KEYS` (packages/shared/src/agents/agentIcons.ts), against which
 * the agent codegen validates every `iconKey`; `Record<AgentIconKey, …>` makes
 * a missing mapping a compile error rather than a silent fallback to the
 * sparkle. Sibling copies: `packages/chat/src/lib/agentIcons.ts` (same Phosphor
 * set) and `apps/mobile/components/chat/sidebarIcons.ts` (Ionicons).
 */
const ICON_REGISTRY: Record<AgentIconKey, IconType> = {
  sparkle: PiSparkle,
  megaphone: PiMegaphone,
  buildings: PiBuildings,
  'magnifying-glass': PiMagnifyingGlass,
  'chats-circle': PiChatsCircle,
  microphone: PiMicrophone,
  'book-open-text': PiBookOpenText,
  'hand-heart': PiHandHeart,
  'file-text': PiFileText,
  bird: PiBird,
  image: PiImage,
  'image-square': PiImagesSquare,
  'layout-grid': PiSquaresFour,
  table: PiTable,
  'projector-screen-chart': PiProjectorScreenChart,
  scales: PiScales,
  bank: PiBank,
};

/** Lookup view — `Agent.iconKey` is a free string (user agents carry Phosphor names). */
const iconByKey: Readonly<Partial<Record<string, IconType>>> = ICON_REGISTRY;

const FALLBACK_ICON: IconType = PiSparkle;

/**
 * Die Landesverband-Agents tragen kein `iconKey`; jede Familie teilt sich ihr
 * Icon über das Präfix — ein neuer Landesverband braucht hier keine Änderung.
 */
const LV_FAMILY_ICONS: readonly (readonly [prefix: string, icon: IconType])[] = [
  ['gruenerator-oeffentlichkeitsarbeit', PiMegaphone],
  ['gruenerator-buergeranfragen', PiEnvelopeSimple],
  ['gruenerator-wahlpruefsteine', PiListChecks],
  ['gruenerator-beschluesse', PiGavel],
  ['gruenerator-wahlprogramm', PiBookOpenText],
];

export function getAgentIcon(identifier: string): IconType {
  const lvIcon = LV_FAMILY_ICONS.find(([prefix]) => identifier.startsWith(`${prefix}-`))?.[1];
  if (lvIcon) return lvIcon;
  const agent = VISIBLE_SLIM_AGENTS.find((a) => a.identifier === identifier);
  if (agent?.iconKey) return iconByKey[agent.iconKey] ?? FALLBACK_ICON;
  return FALLBACK_ICON;
}
