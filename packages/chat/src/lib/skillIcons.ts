import {
  PiAnchor,
  PiBank,
  PiBooks,
  PiBuildings,
  PiCalendarBlank,
  PiChartBar,
  PiPaintBrush,
  PiChatCircle,
  PiChatText,
  PiEnvelopeSimple,
  PiFacebookLogo,
  PiFileText,
  PiFlowerLight,
  PiInstagramLogo,
  PiLightbulb,
  PiLinkedinLogo,
  PiListChecks,
  PiMicrophoneStage,
  PiMountains,
  PiNewspaper,
  PiScales,
  PiSparkle,
  PiTiktokLogo,
  PiTranslate,
  PiTree,
  PiWaves,
  PiXLogo,
} from '@gruenerator/shared/icons';

import type { SkillIcon } from '@gruenerator/shared/agents';

export const SKILL_ICONS: Record<string, SkillIcon> = {
  PiAnchor,
  PiBank,
  PiBooks,
  PiBuildings,
  PiCalendarBlank,
  PiChartBar,
  PiPaintBrush,
  PiChatCircle,
  PiChatText,
  PiEnvelopeSimple,
  PiFacebookLogo,
  PiFileText,
  PiFlowerLight,
  PiInstagramLogo,
  PiLightbulb,
  PiLinkedinLogo,
  PiListChecks,
  PiMicrophoneStage,
  PiMountains,
  PiNewspaper,
  PiScales,
  PiTiktokLogo,
  PiTranslate,
  PiTree,
  PiWaves,
  PiXLogo,
};

export const fallbackSkillIcon: SkillIcon = PiSparkle;

export function resolveSkillIcon(iconKey: string): SkillIcon {
  return SKILL_ICONS[iconKey] ?? fallbackSkillIcon;
}
