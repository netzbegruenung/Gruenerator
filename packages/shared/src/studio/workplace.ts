import {
  WORKPLACE_SECTION_IDS,
  type WorkplaceManifest,
  type WorkplaceSectionId,
} from '@gruenerator/contracts';

import { isToolOfferedIn, type InstanceId } from '../instances/index.js';

import { STUDIO_FORMATS, studioFormatHref, type StudioFormat } from './formats.js';

/**
 * The Workplace a person sees, the same on web and in the app. The API answers
 * `GET /api/workplace` with it; a client builds the same thing itself while that
 * answer is on its way or the phone is offline. What a platform cannot do (an
 * action the app has no screen for, a device the Video-Editor cannot export on)
 * stays that platform's call on top of this.
 */
export interface WorkplaceAudience {
  instance: InstanceId;
  isAdmin: boolean;
  /** Whether the account is unlocked for Sites. */
  hasSites: boolean;
  /** Whether the account is unlocked for KI-Schnitt; instance admins always are. */
  hasKiSchnitt?: boolean;
}

/** The format tiles this person may see: the instance offers the tool, KI-Schnitt and Sites for unlocked accounts. */
export function workplaceFormats({
  instance,
  isAdmin,
  hasSites,
  hasKiSchnitt = isAdmin,
}: WorkplaceAudience): StudioFormat[] {
  return STUDIO_FORMATS.filter((format) => {
    // The Office template gallery has its own sections further down the page.
    if (format.id === 'vorlagen') return false;
    if ('kiSchnittOnly' in format && format.kiSchnittOnly && !hasKiSchnitt) return false;
    if ('sitesOnly' in format && format.sitesOnly && !hasSites) return false;
    const toolId = 'toolId' in format.target ? format.target.toolId : null;
    return !toolId || isToolOfferedIn(toolId, instance);
  });
}

export function buildWorkplaceManifest(
  audience: WorkplaceAudience,
  /**
   * Whether the app's web viewer may open a page. The API passes its handoff
   * allowlist; a client building the fallback leaves it out, because it only
   * meets tiles it knows by id.
   */
  isEmbeddable: (href: string) => boolean = () => false
): WorkplaceManifest & { sections: WorkplaceSectionId[] } {
  return {
    sections: [...WORKPLACE_SECTION_IDS],
    tiles: workplaceFormats(audience).map((format) => {
      const href = studioFormatHref(format);
      return {
        id: format.id,
        title: format.title,
        detail: format.detail,
        ratio: [format.ratio[0], format.ratio[1]],
        href,
        embeddable: href !== null && isEmbeddable(href),
      };
    }),
  };
}

/** The bundled definition of a tile the server names, or null for one this build does not know. */
export function knownStudioFormat(id: string): StudioFormat | null {
  return STUDIO_FORMATS.find((format) => format.id === id) ?? null;
}
